//! The one place HTTP clients start from.

/// A `reqwest` client builder with certificate checking that works on this platform.
///
/// Desktop: reqwest's default, the operating system's verifier. Android: that verifier needs
/// Java classes and a setup call we don't ship, so the client trusts exactly Mozilla's CA
/// roots, built into the app. Certificates are always checked on every platform.
pub fn client_builder() -> reqwest::ClientBuilder {
    let builder = reqwest::Client::builder();
    #[cfg(target_os = "android")]
    let builder = builder.tls_certs_only(
        webpki_root_certs::TLS_SERVER_ROOT_CERTS
            .iter()
            .filter_map(|der| reqwest::Certificate::from_der(der).ok()),
    );
    builder
}
