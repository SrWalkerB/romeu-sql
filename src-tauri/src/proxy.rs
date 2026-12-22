//! Local ports that open a saved database to other programs on this computer. Those programs
//! sign in with a password made only for the proxy and never see the saved one.

mod session;
mod tls;

use crate::db::types::{ConnectionInput, DbEngine};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::async_runtime::JoinHandle;
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;

use session::Target;

const MIN_PASSWORD_LENGTH: usize = 16;

#[derive(Default)]
pub struct ProxyState {
    running: tokio::sync::Mutex<HashMap<String, RunningProxy>>,
}

struct RunningProxy {
    port: u16,
    target: String,
    database: String,
    activity: Arc<Activity>,
    cancel: CancellationToken,
    listener: JoinHandle<()>,
}

#[derive(Default)]
struct Activity {
    clients: AtomicUsize,
    last_error: Mutex<Option<String>>,
}

impl Activity {
    fn set_error(&self, error: Option<String>) {
        *self.last_error.lock().unwrap_or_else(|e| e.into_inner()) = error;
    }
}

/// Counts a client until it is dropped, which also happens when the proxy stops.
struct ClientGuard(Arc<Activity>);

impl ClientGuard {
    fn new(activity: Arc<Activity>) -> Self {
        activity.clients.fetch_add(1, Ordering::Relaxed);
        Self(activity)
    }
}

impl Drop for ClientGuard {
    fn drop(&mut self) {
        self.0.clients.fetch_sub(1, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyStatus {
    pub connection_id: String,
    pub port: u16,
    pub target: String,
    pub database: String,
    pub clients: usize,
    pub last_error: Option<String>,
}

impl ProxyState {
    async fn start(
        &self,
        connection_id: String,
        connection: ConnectionInput,
        local_port: u16,
        password: String,
    ) -> Result<(), String> {
        if connection.engine != DbEngine::Postgres {
            return Err("The proxy only supports PostgreSQL.".into());
        }
        if connection.password.as_deref().unwrap_or("").is_empty() {
            return Err("No password is saved for this connection.".into());
        }
        if password.len() < MIN_PASSWORD_LENGTH {
            return Err("The proxy password is too short.".into());
        }
        let host = connection
            .host
            .trim()
            .trim_start_matches('[')
            .trim_end_matches(']')
            .to_string();
        let remote_port: u16 = connection
            .port
            .trim()
            .parse()
            .map_err(|_| "This connection has an invalid port.".to_string())?;
        if host.is_empty() {
            return Err("This connection has no host.".into());
        }
        if local_port != 0 && local_port < 1024 {
            return Err("Use a port between 1024 and 65535.".into());
        }

        let mut running = self.running.lock().await;
        if running.contains_key(&connection_id) {
            return Err("The proxy for this connection is already running.".into());
        }
        let listener = TcpListener::bind(("127.0.0.1", local_port))
            .await
            .map_err(|error| format!("Could not listen on 127.0.0.1:{local_port}: {error}"))?;
        let port = listener
            .local_addr()
            .map_err(|error| error.to_string())?
            .port();
        if port == remote_port && matches!(host.as_str(), "localhost" | "127.0.0.1") {
            return Err("The proxy cannot forward to itself. Choose another port.".into());
        }

        let database = connection.database.clone();
        let target = format!("{host}:{remote_port}");
        let activity = Arc::new(Activity::default());
        let cancel = CancellationToken::new();
        let listener = tauri::async_runtime::spawn(serve(
            listener,
            Arc::new(Target {
                connection,
                host,
                port: remote_port,
                password,
            }),
            activity.clone(),
            cancel.clone(),
        ));
        running.insert(
            connection_id,
            RunningProxy {
                port,
                target,
                database,
                activity,
                cancel,
                listener,
            },
        );
        Ok(())
    }

    /// Returns once the port is free again.
    async fn stop(&self, connection_id: &str) {
        let stopped = self.running.lock().await.remove(connection_id);
        if let Some(proxy) = stopped {
            proxy.cancel.cancel();
            let _ = proxy.listener.await;
        }
    }

    async fn list(&self) -> Vec<ProxyStatus> {
        self.running
            .lock()
            .await
            .iter()
            .map(|(connection_id, proxy)| ProxyStatus {
                connection_id: connection_id.clone(),
                port: proxy.port,
                target: proxy.target.clone(),
                database: proxy.database.clone(),
                clients: proxy.activity.clients.load(Ordering::Relaxed),
                last_error: proxy
                    .activity
                    .last_error
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .clone(),
            })
            .collect()
    }
}

async fn serve(
    listener: TcpListener,
    target: Arc<Target>,
    activity: Arc<Activity>,
    cancel: CancellationToken,
) {
    loop {
        let accepted = tokio::select! {
            _ = cancel.cancelled() => return,
            accepted = listener.accept() => accepted,
        };
        let client = match accepted {
            Ok((client, _)) => client,
            Err(error) => {
                activity.set_error(Some(error.to_string()));
                tokio::time::sleep(Duration::from_millis(200)).await;
                continue;
            }
        };
        let (target, activity, cancel) = (target.clone(), activity.clone(), cancel.clone());
        tauri::async_runtime::spawn(async move {
            let _guard = ClientGuard::new(activity.clone());
            tokio::select! {
                _ = cancel.cancelled() => {}
                _ = session::run(client, &target, |error| activity.set_error(error)) => {}
            }
        });
    }
}

#[tauri::command]
pub async fn proxy_start(
    state: tauri::State<'_, ProxyState>,
    connection_id: String,
    connection: ConnectionInput,
    local_port: u16,
    password: String,
) -> Result<Vec<ProxyStatus>, String> {
    state
        .start(connection_id, connection, local_port, password)
        .await?;
    Ok(state.list().await)
}

#[tauri::command]
pub async fn proxy_stop(
    state: tauri::State<'_, ProxyState>,
    connection_id: String,
) -> Result<Vec<ProxyStatus>, String> {
    state.stop(&connection_id).await;
    Ok(state.list().await)
}

#[tauri::command]
pub async fn proxy_list(state: tauri::State<'_, ProxyState>) -> Result<Vec<ProxyStatus>, String> {
    Ok(state.list().await)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::DbPoolState;

    const PASSWORD: &str = "only-for-the-proxy";

    fn database(port: u16) -> ConnectionInput {
        serde_json::from_value(serde_json::json!({
            "type": "postgres", "host": "127.0.0.1", "port": port.to_string(),
            "database": "postgres", "username": "postgres", "password": "the saved one",
        }))
        .unwrap()
    }

    fn through(proxy_port: u16, database: &ConnectionInput) -> ConnectionInput {
        ConnectionInput {
            host: "127.0.0.1".into(),
            port: proxy_port.to_string(),
            username: "anyone".into(),
            password: Some(PASSWORD.into()),
            ssl_mode: Some("prefer".into()),
            ..database.clone()
        }
    }

    async fn query(connection: &ConnectionInput, sql: &str) -> Result<serde_json::Value, String> {
        let rows = DbPoolState::new().select(connection, sql).await?;
        Ok(serde_json::json!(rows))
    }

    #[tokio::test]
    async fn refuses_wrong_passwords_and_other_databases_before_reaching_the_server() {
        let server = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let connection = database(server.local_addr().unwrap().port());
        let state = ProxyState::default();
        state
            .start("a".into(), connection.clone(), 0, PASSWORD.into())
            .await
            .unwrap();
        let good = through(state.list().await[0].port, &connection);

        let saved = ConnectionInput {
            password: connection.password.clone(),
            ..good.clone()
        };
        let error = query(&saved, "SELECT 1").await.unwrap_err();
        assert!(error.contains("Wrong password"), "{error}");
        let elsewhere = ConnectionInput {
            database: "other".into(),
            ..good
        };
        let error = query(&elsewhere, "SELECT 1").await.unwrap_err();
        assert!(error.contains("only opens the postgres"), "{error}");

        let reached = tokio::time::timeout(Duration::from_millis(100), server.accept()).await;
        assert!(reached.is_err());
        assert!(state.list().await[0].last_error.is_some());
        state.stop("a").await;
    }

    #[tokio::test]
    async fn frees_the_port_when_stopped_and_reports_failures() {
        let busy = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let busy_port = busy.local_addr().unwrap().port();
        let state = ProxyState::default();
        let start =
            |port, password: &str| state.start("a".into(), database(1), port, password.to_string());
        assert!(start(busy_port, PASSWORD).await.is_err());
        assert!(start(0, "short").await.is_err());
        assert!(state.list().await.is_empty());

        start(0, PASSWORD).await.unwrap();
        assert!(start(0, PASSWORD).await.is_err());
        let port = state.list().await[0].port;
        let error = query(&through(port, &database(1)), "SELECT 1")
            .await
            .unwrap_err();
        assert!(error.contains("Could not reach"), "{error}");

        state.stop("a").await;
        assert!(state.list().await.is_empty());
        start(port, PASSWORD).await.unwrap();
        state.stop("a").await;
    }

    #[tokio::test]
    async fn signs_in_with_the_saved_password_when_enabled() {
        if std::env::var("ROMEU_SQL_TEST_POSTGRES").ok().as_deref() != Some("1") {
            return;
        }
        let var = |name: &str, default: &str| {
            std::env::var(format!("ROMEU_SQL_TEST_PG_{name}")).unwrap_or_else(|_| default.into())
        };
        let connection = ConnectionInput {
            host: var("HOST", "localhost"),
            port: var("PORT", "5432"),
            database: var("DATABASE", "postgres"),
            username: var("USERNAME", "postgres"),
            password: Some(var("PASSWORD", "postgres")),
            ..database(1)
        };
        let state = ProxyState::default();
        state
            .start("a".into(), connection.clone(), 0, PASSWORD.into())
            .await
            .unwrap();
        let good = through(state.list().await[0].port, &connection);
        let rows = query(&good, "SELECT current_user::text AS name").await;
        assert_eq!(rows.unwrap()[0]["name"], connection.username);
        assert!(state.list().await[0].last_error.is_none());
        state.stop("a").await;
        let port: u16 = good.port.parse().unwrap();
        assert!(tokio::net::TcpStream::connect(("127.0.0.1", port))
            .await
            .is_err());
    }
}
