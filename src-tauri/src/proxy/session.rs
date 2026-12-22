//! One client of the proxy. Only signing in is understood here: the client proves it knows
//! the proxy password, the proxy signs in to the database with the saved one, and from
//! there on the bytes are relayed as they are.

use super::tls;
use crate::db::types::ConnectionInput;
use postgres_protocol::authentication::md5_hash;
use postgres_protocol::authentication::sasl::{ChannelBinding, ScramSha256, SCRAM_SHA_256};
use std::io;
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;

const CLIENT_LOGIN_TIMEOUT: Duration = Duration::from_secs(60);
const SERVER_LOGIN_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_LOGIN_MESSAGE: usize = 64 * 1024;

const PROTOCOL_3: i32 = 3 << 16;
const CANCEL_REQUEST: i32 = 80877102;
const SSL_REQUEST: i32 = 80877103;
const GSS_REQUEST: i32 = 80877104;

const INVALID_PASSWORD: &str = "28P01";
const INVALID_DATABASE: &str = "3D000";
const CONNECTION_FAILURE: &str = "08006";

pub struct Target {
    pub connection: ConnectionInput,
    pub host: String,
    pub port: u16,
    /// What clients must send. Never the database password.
    pub password: String,
}

trait Stream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> Stream for T {}

enum Request {
    Start { parameters: Vec<(String, String)> },
    Cancel { packet: Vec<u8> },
}

/// Why the database could not be used: its own reply when there is one.
struct ServerError {
    message: String,
    reply: Option<Vec<u8>>,
}

impl From<String> for ServerError {
    fn from(message: String) -> Self {
        Self {
            message,
            reply: None,
        }
    }
}

impl From<io::Error> for ServerError {
    fn from(error: io::Error) -> Self {
        format!("The database closed the connection: {error}").into()
    }
}

/// `report` gets the last problem worth showing to the user, or `None` after a good login.
pub async fn run(mut client: TcpStream, target: &Target, report: impl Fn(Option<String>)) {
    let _ = client.set_nodelay(true);
    let login = tokio::time::timeout(CLIENT_LOGIN_TIMEOUT, accept_client(&mut client, target));
    let parameters = match login.await {
        Ok(Ok(Ok(Request::Start { parameters }))) => parameters,
        Ok(Ok(Ok(Request::Cancel { packet }))) => {
            if let Ok(mut server) = open_server(target).await {
                let _ = server.write_all(&packet).await;
                let _ = server.shutdown().await;
            }
            return;
        }
        Ok(Ok(Err((code, message)))) => {
            let _ = client.write_all(&error_response(code, &message)).await;
            let _ = client.shutdown().await;
            report(Some(message));
            return;
        }
        // Gave up before signing in, as `psql` does to ask for the password.
        Ok(Err(_)) | Err(_) => return,
    };

    let login = tokio::time::timeout(SERVER_LOGIN_TIMEOUT, sign_in(target, &parameters));
    let mut server = match login
        .await
        .unwrap_or_else(|_| Err(format!("{}:{} timed out", target.host, target.port).into()))
    {
        Ok(server) => server,
        Err(error) => {
            let reply = error
                .reply
                .unwrap_or_else(|| error_response(CONNECTION_FAILURE, &error.message));
            let _ = client.write_all(&reply).await;
            let _ = client.shutdown().await;
            report(Some(error.message));
            return;
        }
    };
    report(None);
    if client
        .write_all(&message(b'R', &0i32.to_be_bytes()))
        .await
        .is_err()
    {
        return;
    }
    // Either side hanging up is how these connections normally end.
    let _ = tokio::io::copy_bidirectional(&mut client, &mut server).await;
}

type Refusal = (&'static str, String);

async fn accept_client(
    client: &mut TcpStream,
    target: &Target,
) -> io::Result<Result<Request, Refusal>> {
    let (version, body) = loop {
        let length = client.read_i32().await?;
        let length = usize::try_from(length).unwrap_or(0);
        if !(8..=MAX_LOGIN_MESSAGE).contains(&length) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let code = client.read_i32().await?;
        let mut body = vec![0; length - 8];
        client.read_exact(&mut body).await?;
        match code {
            // Traffic to this port never leaves the computer.
            SSL_REQUEST | GSS_REQUEST => client.write_all(b"N").await?,
            CANCEL_REQUEST => {
                let mut packet = (length as i32).to_be_bytes().to_vec();
                packet.extend(code.to_be_bytes());
                packet.extend(body);
                return Ok(Ok(Request::Cancel { packet }));
            }
            _ => break (code, body),
        }
    };
    if version >> 16 != 3 {
        return Err(io::ErrorKind::InvalidData.into());
    }

    let mut texts = body
        .split(|byte| *byte == 0)
        .map(|text| String::from_utf8_lossy(text).into_owned());
    let mut parameters = Vec::new();
    while let (Some(key), Some(value)) = (texts.next(), texts.next()) {
        if key.is_empty() {
            break;
        }
        parameters.push((key, value));
    }

    let (extensions, parameters): (Vec<_>, Vec<_>) = parameters
        .into_iter()
        .partition(|(key, _)| key.starts_with("_pq_."));
    if version != PROTOCOL_3 || !extensions.is_empty() {
        let mut answer = PROTOCOL_3.to_be_bytes().to_vec();
        answer.extend((extensions.len() as i32).to_be_bytes());
        for (name, _) in &extensions {
            push_text(&mut answer, name);
        }
        client.write_all(&message(b'v', &answer)).await?;
    }

    client
        .write_all(&message(b'R', &3i32.to_be_bytes()))
        .await?;
    let (kind, body) = read_message(client).await?;
    let sent = body.strip_suffix(&[0]).unwrap_or(&body);
    if kind != b'p' || !same_secret(sent, target.password.as_bytes()) {
        let message = "Wrong password for the Romeu SQL proxy.".to_string();
        return Ok(Err((INVALID_PASSWORD, message)));
    }

    let database = &target.connection.database;
    let wanted = parameters.iter().find(|(key, _)| key == "database");
    if let Some((_, wanted)) = wanted.filter(|(_, wanted)| wanted != database) {
        let message = format!("This proxy only opens the {database} database, not {wanted}.");
        return Ok(Err((INVALID_DATABASE, message)));
    }
    Ok(Ok(Request::Start { parameters }))
}

async fn open_server(target: &Target) -> Result<Box<dyn Stream>, String> {
    let address = format!("{}:{}", target.host, target.port);
    let failed = |error: io::Error| format!("Could not reach {address}: {error}");
    let mut server = TcpStream::connect((target.host.as_str(), target.port))
        .await
        .map_err(failed)?;
    let _ = server.set_nodelay(true);

    let mode = target.connection.ssl_mode.as_deref().unwrap_or("prefer");
    if mode == "disable" {
        return Ok(Box::new(server));
    }
    let mut request = 8i32.to_be_bytes().to_vec();
    request.extend(SSL_REQUEST.to_be_bytes());
    server.write_all(&request).await.map_err(failed)?;
    match server.read_u8().await.map_err(failed)? {
        b'S' => Ok(Box::new(
            tls::connect(server, &target.connection, &target.host).await?,
        )),
        b'N' if matches!(mode, "prefer" | "allow" | "") => Ok(Box::new(server)),
        b'N' => Err("The database does not support TLS.".into()),
        _ => Err(format!("{address} did not answer like PostgreSQL.")),
    }
}

async fn sign_in(
    target: &Target,
    parameters: &[(String, String)],
) -> Result<Box<dyn Stream>, ServerError> {
    let mut server = open_server(target).await?;
    let user = target.connection.username.as_str();
    let password = target.connection.password.as_deref().unwrap_or_default();

    let mut startup = PROTOCOL_3.to_be_bytes().to_vec();
    push_text(&mut startup, "user");
    push_text(&mut startup, user);
    push_text(&mut startup, "database");
    push_text(&mut startup, &target.connection.database);
    for (key, value) in parameters {
        if key != "user" && key != "database" {
            push_text(&mut startup, key);
            push_text(&mut startup, value);
        }
    }
    startup.push(0);
    let mut packet = (startup.len() as i32 + 4).to_be_bytes().to_vec();
    packet.extend(startup);
    server.write_all(&packet).await?;

    let mut scram: Option<ScramSha256> = None;
    let invalid = || ServerError::from("The database sent an invalid login message.".to_string());
    loop {
        let (kind, body) = read_message(&mut server).await?;
        match kind {
            b'R' => {}
            b'E' => {
                return Err(ServerError {
                    message: error_text(&body),
                    reply: Some(message(b'E', &body)),
                })
            }
            b'N' => continue,
            _ => return Err(invalid()),
        }
        let (code, data) = body.split_first_chunk::<4>().ok_or_else(invalid)?;
        let answer = match i32::from_be_bytes(*code) {
            0 => return Ok(server),
            3 => text_bytes(password),
            5 => {
                let salt = data.try_into().map_err(|_| invalid())?;
                text_bytes(&md5_hash(user.as_bytes(), password.as_bytes(), salt))
            }
            10 => {
                if !data
                    .split(|byte| *byte == 0)
                    .any(|name| name == SCRAM_SHA_256.as_bytes())
                {
                    return Err("The database asks for an unsupported login method."
                        .to_string()
                        .into());
                }
                let state = ScramSha256::new(password.as_bytes(), ChannelBinding::unsupported());
                let mut answer = text_bytes(SCRAM_SHA_256);
                answer.extend((state.message().len() as i32).to_be_bytes());
                answer.extend(state.message());
                scram = Some(state);
                answer
            }
            11 => {
                let state = scram.as_mut().ok_or_else(invalid)?;
                state.update(data)?;
                state.message().to_vec()
            }
            12 => {
                scram.as_mut().ok_or_else(invalid)?.finish(data)?;
                continue;
            }
            _ => {
                return Err("The database asks for an unsupported login method."
                    .to_string()
                    .into())
            }
        };
        server.write_all(&message(b'p', &answer)).await?;
        server.flush().await?;
    }
}

async fn read_message(stream: &mut (impl AsyncRead + Unpin)) -> io::Result<(u8, Vec<u8>)> {
    let kind = stream.read_u8().await?;
    let length = usize::try_from(stream.read_i32().await?).unwrap_or(0);
    if !(4..=MAX_LOGIN_MESSAGE).contains(&length) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut body = vec![0; length - 4];
    stream.read_exact(&mut body).await?;
    Ok((kind, body))
}

fn message(kind: u8, body: &[u8]) -> Vec<u8> {
    let mut packet = vec![kind];
    packet.extend((body.len() as i32 + 4).to_be_bytes());
    packet.extend(body);
    packet
}

fn push_text(packet: &mut Vec<u8>, text: &str) {
    packet.extend(text.as_bytes());
    packet.push(0);
}

fn text_bytes(text: &str) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(text.len() + 1);
    push_text(&mut bytes, text);
    bytes
}

fn error_response(code: &str, text: &str) -> Vec<u8> {
    let mut body = Vec::new();
    for (field, value) in [("S", "FATAL"), ("V", "FATAL"), ("C", code), ("M", text)] {
        body.extend(field.as_bytes());
        push_text(&mut body, value);
    }
    body.push(0);
    message(b'E', &body)
}

fn error_text(body: &[u8]) -> String {
    body.split(|byte| *byte == 0)
        .find_map(|field| field.strip_prefix(b"M"))
        .map(|text| String::from_utf8_lossy(text).into_owned())
        .unwrap_or_else(|| "The database refused the connection.".into())
}

/// Takes the same time wherever the first difference is.
fn same_secret(left: &[u8], right: &[u8]) -> bool {
    left.len() == right.len()
        && left
            .iter()
            .zip(right)
            .fold(0, |difference, (a, b)| difference | (a ^ b))
            == 0
}
