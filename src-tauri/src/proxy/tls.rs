use crate::db::types::ConnectionInput;
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::client::WebPkiServerVerifier;
use rustls::crypto::{verify_tls12_signature, verify_tls13_signature, CryptoProvider};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{
    CertificateError, ClientConfig, DigitallySignedStruct, Error, RootCertStore, SignatureScheme,
};
use std::sync::Arc;
use tokio::net::TcpStream;
use tokio_rustls::{client::TlsStream, TlsConnector};

/// Same meaning as in the rest of the app: only the `verify-*` modes check the certificate.
pub async fn connect(
    server: TcpStream,
    connection: &ConnectionInput,
    host: &str,
) -> Result<TlsStream<TcpStream>, String> {
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let builder = ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .map_err(|error| error.to_string())?;
    let mode = connection.ssl_mode.as_deref().unwrap_or("prefer");
    let config = if mode == "verify-full" {
        builder.with_root_certificates(trusted_roots(connection)?)
    } else {
        let chain = if mode == "verify-ca" {
            let roots = Arc::new(trusted_roots(connection)?);
            Some(
                WebPkiServerVerifier::builder_with_provider(roots, provider.clone())
                    .build()
                    .map_err(|error| error.to_string())?,
            )
        } else {
            None
        };
        builder
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(RelaxedVerifier { chain, provider }))
    }
    .with_no_client_auth();

    let name = ServerName::try_from(host.to_string()).map_err(|error| error.to_string())?;
    TlsConnector::from(Arc::new(config))
        .connect(name, server)
        .await
        .map_err(|error| format!("TLS with the database failed: {error}"))
}

fn trusted_roots(connection: &ConnectionInput) -> Result<RootCertStore, String> {
    let mut roots = RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let path = connection.ssl_root_cert.as_deref().unwrap_or("").trim();
    if !path.is_empty() {
        let certificates = CertificateDer::pem_file_iter(path)
            .map_err(|error| format!("Could not read the certificate {path}: {error}"))?;
        for certificate in certificates {
            let certificate =
                certificate.map_err(|error| format!("Invalid certificate {path}: {error}"))?;
            roots
                .add(certificate)
                .map_err(|error| format!("Invalid certificate {path}: {error}"))?;
        }
    }
    Ok(roots)
}

/// Accepts any host name, and any certificate at all when there is no `chain` to check.
#[derive(Debug)]
struct RelaxedVerifier {
    chain: Option<Arc<WebPkiServerVerifier>>,
    provider: Arc<CryptoProvider>,
}

impl ServerCertVerifier for RelaxedVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        intermediates: &[CertificateDer<'_>],
        server_name: &ServerName<'_>,
        ocsp_response: &[u8],
        now: UnixTime,
    ) -> Result<ServerCertVerified, Error> {
        let Some(chain) = &self.chain else {
            return Ok(ServerCertVerified::assertion());
        };
        match chain.verify_server_cert(end_entity, intermediates, server_name, ocsp_response, now) {
            Err(Error::InvalidCertificate(
                CertificateError::NotValidForName | CertificateError::NotValidForNameContext { .. },
            )) => Ok(ServerCertVerified::assertion()),
            result => result,
        }
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        let algorithms = &self.provider.signature_verification_algorithms;
        verify_tls12_signature(message, cert, dss, algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, Error> {
        let algorithms = &self.provider.signature_verification_algorithms;
        verify_tls13_signature(message, cert, dss, algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.provider
            .signature_verification_algorithms
            .supported_schemes()
    }
}
