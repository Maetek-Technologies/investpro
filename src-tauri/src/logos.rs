//! Company logos for the screener (and later the company card). The webview's CSP allows
//! only `'self'` and `data:` images, so the webview never contacts a logo host itself.
//! Instead Rust fetches the image and hands back a `data:` URI (`fetch_logo`, IPC.md).
//!
//! Guard rails:
//! - Only URLs that a ClearStreet response returned recently can be fetched ([`LogoService::remember`]),
//!   so the webview can't use this to make Rust request arbitrary addresses.
//! - https only, standard port, no IP-literal or `localhost` hosts (the mock build also
//!   allows its own `http://localhost:4011`). Redirects follow the same rules, at most 3.
//! - A separate HTTP client: no ClearStreet key, no cookies, no retries.
//! - At most [`MAX_LOGO_BYTES`], and only PNG, JPEG, GIF, WebP or SVG (checked against the
//!   bytes too, not just the header). SVG inside `<img>` can't run scripts.
//! - Results (including failures, for a while) are cached in memory, bounded by count
//!   and total bytes. At most [`MAX_IN_FLIGHT`] fetches at once.

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::Engine;
use tokio::sync::Semaphore;

use crate::error::AppError;

/// Largest image accepted.
pub const MAX_LOGO_BYTES: usize = 256 * 1024;
/// Longest URL accepted.
pub const MAX_URL_LEN: usize = 2048;
/// How many remembered URLs are kept (oldest dropped first).
pub const URL_CAPACITY: usize = 5000;
/// Cached images: at most this many…
pub const CACHE_ENTRIES: usize = 1000;
/// …and at most this many bytes of image data in total.
pub const CACHE_BYTES: usize = 24 * 1024 * 1024;
/// A failed fetch isn't tried again for this long.
pub const FAILURE_TTL: Duration = Duration::from_secs(10 * 60);
/// Fetches running at once.
pub const MAX_IN_FLIGHT: usize = 6;
const TIMEOUT: Duration = Duration::from_secs(10);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_REDIRECTS: usize = 3;

/// Field names that hold an image URL in screener results.
pub fn is_logo_field(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.contains("logo") || n.contains("image") || n.contains("icon")
}

/// The mock build's own origin may serve logos over plain http (docs/TESTING.md §4).
#[cfg(not(feature = "prod"))]
fn is_mock_origin(url: &url::Url) -> bool {
    url::Url::parse(crate::config::BASE_URL).is_ok_and(|base| base.origin() == url.origin())
}
#[cfg(feature = "prod")]
fn is_mock_origin(_url: &url::Url) -> bool {
    false
}

/// Checks a logo URL's shape: https on the default port, a DNS host name that isn't
/// `localhost` or an IP literal, no user info. `Err` carries the reason (for logs only).
pub fn check_url(raw: &str) -> Result<url::Url, &'static str> {
    if raw.is_empty() || raw.len() > MAX_URL_LEN {
        return Err("length");
    }
    let url = url::Url::parse(raw).map_err(|_| "parse")?;
    if is_mock_origin(&url) {
        return Ok(url);
    }
    if url.scheme() != "https" {
        return Err("scheme");
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("userinfo");
    }
    if url.port().is_some() {
        return Err("port");
    }
    match url.host() {
        Some(url::Host::Domain(d)) => {
            let d = d.trim_end_matches('.').to_ascii_lowercase();
            if d == "localhost" || d.ends_with(".localhost") || !d.contains('.') {
                return Err("host");
            }
        }
        // IP literals (v4 or v6) could reach this machine or the local network.
        _ => return Err("host"),
    }
    Ok(url)
}

/// The image's MIME type from its first bytes, if it's one we accept.
pub fn sniff_image(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    // SVG: text that starts (after a BOM, whitespace, an XML declaration or comments) with
    // an <svg> element somewhere in the first 1 KB.
    let head = &bytes[..bytes.len().min(1024)];
    let text = std::str::from_utf8(head)
        .ok()
        .or_else(|| {
            // A multi-byte character may be cut at 1 KB; drop the partial tail.
            std::str::from_utf8(&head[..head.len().saturating_sub(3)]).ok()
        })?
        .trim_start_matches('\u{feff}')
        .trim_start();
    if text.starts_with('<') && text.to_ascii_lowercase().contains("<svg") {
        return Some("image/svg+xml");
    }
    None
}

/// `data:` URI for an image whose type was sniffed.
pub fn to_data_uri(bytes: &[u8]) -> Option<String> {
    let mime = sniff_image(bytes)?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

#[derive(Clone)]
enum Cached {
    Ok(std::sync::Arc<str>),
    Failed(Instant),
}

#[derive(Default)]
struct UrlSet {
    order: VecDeque<String>,
    set: HashSet<String>,
}

#[derive(Default)]
struct Cache {
    order: VecDeque<String>,
    map: HashMap<String, Cached>,
    bytes: usize,
}

impl Cache {
    fn size_of(c: &Cached) -> usize {
        match c {
            Cached::Ok(s) => s.len(),
            Cached::Failed(_) => 0,
        }
    }

    fn insert(&mut self, url: String, value: Cached) {
        if let Some(old) = self.map.remove(&url) {
            self.bytes -= Self::size_of(&old);
            self.order.retain(|u| u != &url);
        }
        self.bytes += Self::size_of(&value);
        self.map.insert(url.clone(), value);
        self.order.push_back(url);
        while self.map.len() > CACHE_ENTRIES || self.bytes > CACHE_BYTES {
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            if let Some(old) = self.map.remove(&oldest) {
                self.bytes -= Self::size_of(&old);
            }
        }
    }
}

/// Why a logo couldn't be shown. Only for logs and tests; the UI gets one message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogoFailure {
    NotRemembered,
    BadUrl,
    Network,
    Status,
    TooLarge,
    NotAnImage,
}

/// What the network step returns: the body, or why it failed.
#[async_trait::async_trait]
pub trait LogoFetcher: Send + Sync {
    async fn get(&self, url: &url::Url) -> Result<Vec<u8>, LogoFailure>;
}

/// Remembered URLs + cache + the fetcher.
pub struct LogoService {
    urls: Mutex<UrlSet>,
    cache: Mutex<Cache>,
    in_flight: Semaphore,
    fetcher: Box<dyn LogoFetcher>,
}

impl LogoService {
    pub fn new(fetcher: Box<dyn LogoFetcher>) -> Self {
        Self {
            urls: Mutex::new(UrlSet::default()),
            cache: Mutex::new(Cache::default()),
            in_flight: Semaphore::new(MAX_IN_FLIGHT),
            fetcher,
        }
    }

    /// Remembers URLs a ClearStreet response returned, so `fetch_logo` may load them.
    pub fn remember<'a>(&self, urls: impl IntoIterator<Item = &'a str>) {
        let Ok(mut inner) = self.urls.lock() else {
            return;
        };
        for url in urls {
            if url.len() > MAX_URL_LEN || inner.set.contains(url) {
                continue;
            }
            inner.set.insert(url.to_string());
            inner.order.push_back(url.to_string());
            while inner.order.len() > URL_CAPACITY {
                if let Some(old) = inner.order.pop_front() {
                    inner.set.remove(&old);
                }
            }
        }
    }

    /// Remembers the logo URLs in a page of screener rows.
    pub fn remember_screener_rows(&self, rows: &[crate::clearstreet::models::ScreenerRow]) {
        self.remember(
            rows.iter()
                .flatten()
                .filter(|c| is_logo_field(&c.field.name))
                .filter_map(|c| c.value.as_deref()),
        );
    }

    fn is_remembered(&self, url: &str) -> bool {
        self.urls
            .lock()
            .map(|i| i.set.contains(url))
            .unwrap_or(false)
    }

    fn cached(&self, url: &str, now: Instant) -> Option<Result<std::sync::Arc<str>, LogoFailure>> {
        let cache = self.cache.lock().ok()?;
        match cache.map.get(url)? {
            Cached::Ok(s) => Some(Ok(s.clone())),
            Cached::Failed(at) if now.saturating_duration_since(*at) < FAILURE_TTL => {
                Some(Err(LogoFailure::Network))
            }
            Cached::Failed(_) => None,
        }
    }

    fn store(&self, url: &str, value: Cached) {
        if let Ok(mut cache) = self.cache.lock() {
            cache.insert(url.to_string(), value);
        }
    }

    /// The logo at `url` as a `data:` URI.
    pub async fn fetch(&self, url: &str) -> Result<std::sync::Arc<str>, LogoFailure> {
        if !self.is_remembered(url) {
            return Err(LogoFailure::NotRemembered);
        }
        let parsed = check_url(url).map_err(|_| LogoFailure::BadUrl)?;
        if let Some(hit) = self.cached(url, Instant::now()) {
            return hit;
        }
        let _permit = self
            .in_flight
            .acquire()
            .await
            .map_err(|_| LogoFailure::Network)?;
        // Another call may have finished it while this one waited.
        if let Some(hit) = self.cached(url, Instant::now()) {
            return hit;
        }
        let result = self
            .fetcher
            .get(&parsed)
            .await
            .and_then(|bytes| to_data_uri(&bytes).ok_or(LogoFailure::NotAnImage));
        match result {
            Ok(uri) => {
                let uri: std::sync::Arc<str> = uri.into();
                self.store(url, Cached::Ok(uri.clone()));
                Ok(uri)
            }
            Err(e) => {
                self.store(url, Cached::Failed(Instant::now()));
                Err(e)
            }
        }
    }
}

/// `fetch_logo`: the service call with the one message the UI shows (it falls back to a
/// placeholder; the message is only for the console).
pub async fn fetch_logo_service(service: &LogoService, url: &str) -> Result<String, AppError> {
    match service.fetch(url).await {
        Ok(uri) => Ok(uri.to_string()),
        Err(reason) => {
            tracing::debug!(?reason, "logo not shown");
            Err(AppError::api("Couldn't load this logo."))
        }
    }
}

/// The real fetcher: its own reqwest client, no key, no cookies, no retries.
pub struct HttpLogoFetcher {
    http: reqwest::Client,
}

impl HttpLogoFetcher {
    pub fn new() -> Result<Self, AppError> {
        let redirect = reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= MAX_REDIRECTS {
                attempt.error("too many redirects")
            } else if check_url(attempt.url().as_str()).is_err() {
                attempt.stop()
            } else {
                attempt.follow()
            }
        });
        let http = crate::http::client_builder()
            .user_agent(concat!("InvestPro/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(TIMEOUT)
            .retry(reqwest::retry::never())
            .redirect(redirect)
            .build()
            .map_err(|e| AppError::internal_with_cause("Couldn't set up logo loading.", e))?;
        Ok(Self { http })
    }
}

#[async_trait::async_trait]
impl LogoFetcher for HttpLogoFetcher {
    async fn get(&self, url: &url::Url) -> Result<Vec<u8>, LogoFailure> {
        let mut resp = self
            .http
            .get(url.clone())
            .header(reqwest::header::ACCEPT, "image/*")
            .send()
            .await
            .map_err(|_| LogoFailure::Network)?;
        if !resp.status().is_success() {
            return Err(LogoFailure::Status);
        }
        if resp
            .content_length()
            .is_some_and(|n| n > MAX_LOGO_BYTES as u64)
        {
            return Err(LogoFailure::TooLarge);
        }
        let mut body = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(|_| LogoFailure::Network)? {
            if body.len() + chunk.len() > MAX_LOGO_BYTES {
                return Err(LogoFailure::TooLarge);
            }
            body.extend_from_slice(&chunk);
        }
        Ok(body)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR";

    struct Fake {
        calls: Arc<AtomicUsize>,
        body: Result<Vec<u8>, LogoFailure>,
    }

    #[async_trait::async_trait]
    impl LogoFetcher for Fake {
        async fn get(&self, _url: &url::Url) -> Result<Vec<u8>, LogoFailure> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            self.body.clone()
        }
    }

    fn service(body: Result<Vec<u8>, LogoFailure>) -> (LogoService, Arc<AtomicUsize>) {
        let calls = Arc::new(AtomicUsize::new(0));
        let svc = LogoService::new(Box::new(Fake {
            calls: calls.clone(),
            body,
        }));
        (svc, calls)
    }

    #[test]
    fn logo_fields_are_recognised() {
        assert!(is_logo_field("logo_url"));
        assert!(is_logo_field("LogoUrl"));
        assert!(is_logo_field("image_url"));
        assert!(!is_logo_field("symbol"));
        assert!(!is_logo_field("market_cap"));
    }

    #[test]
    fn urls_must_be_plain_https_hosts() {
        assert!(check_url("https://example.com/logos/aapl.png").is_ok());
        assert!(check_url("https://cdn.example.com/a.svg?x=1").is_ok());
        assert_eq!(check_url("http://example.com/a.png"), Err("scheme"));
        assert_eq!(check_url("ftp://example.com/a.png"), Err("scheme"));
        assert_eq!(check_url("file:///etc/passwd"), Err("scheme"));
        assert_eq!(check_url("https://127.0.0.1/a.png"), Err("host"));
        assert_eq!(check_url("https://[::1]/a.png"), Err("host"));
        assert_eq!(check_url("https://10.0.0.5/a.png"), Err("host"));
        assert_eq!(check_url("https://localhost/a.png"), Err("host"));
        assert_eq!(check_url("https://foo.localhost/a.png"), Err("host"));
        assert_eq!(check_url("https://intranet/a.png"), Err("host"));
        assert_eq!(check_url("https://example.com:8443/a.png"), Err("port"));
        assert_eq!(check_url("https://u:p@example.com/a.png"), Err("userinfo"));
        assert_eq!(check_url("not a url"), Err("parse"));
        assert_eq!(check_url(""), Err("length"));
        let long = format!("https://example.com/{}", "a".repeat(MAX_URL_LEN));
        assert_eq!(check_url(&long), Err("length"));
    }

    #[cfg(not(feature = "prod"))]
    #[test]
    fn mock_build_allows_its_own_origin_only() {
        assert!(check_url("http://localhost:4011/__mock/logos/AAPL.svg").is_ok());
        assert_eq!(check_url("http://localhost:4012/a.png"), Err("scheme"));
        assert_eq!(check_url("http://localhost/a.png"), Err("scheme"));
    }

    #[test]
    fn only_known_image_types_pass_the_sniff() {
        assert_eq!(sniff_image(PNG), Some("image/png"));
        assert_eq!(sniff_image(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(sniff_image(b"GIF89a...."), Some("image/gif"));
        assert_eq!(sniff_image(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(
            sniff_image(b"\xEF\xBB\xBF<?xml version=\"1.0\"?>\n<svg xmlns=\"x\"/>"),
            Some("image/svg+xml")
        );
        assert_eq!(
            sniff_image(b"  <svg viewBox='0 0 1 1'/>"),
            Some("image/svg+xml")
        );
        assert_eq!(sniff_image(b"<html><body>hi</body></html>"), None);
        assert_eq!(sniff_image(b"{\"error\":\"nope\"}"), None);
        assert_eq!(sniff_image(b""), None);
    }

    #[test]
    fn data_uri_is_base64_with_the_sniffed_type() {
        let uri = to_data_uri(PNG).expect("png");
        assert!(uri.starts_with("data:image/png;base64,"));
        assert_eq!(to_data_uri(b"<html/>"), None);
    }

    #[tokio::test]
    async fn only_remembered_urls_are_fetched() {
        let (svc, calls) = service(Ok(PNG.to_vec()));
        let url = "https://example.com/logos/aapl.png";
        assert_eq!(svc.fetch(url).await, Err(LogoFailure::NotRemembered));
        assert_eq!(calls.load(Ordering::SeqCst), 0);
        svc.remember([url]);
        assert!(svc.fetch(url).await.is_ok());
        assert_eq!(calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn remembered_but_unsafe_urls_are_refused() {
        let (svc, calls) = service(Ok(PNG.to_vec()));
        let url = "https://192.168.1.1/a.png";
        svc.remember([url]);
        assert_eq!(svc.fetch(url).await, Err(LogoFailure::BadUrl));
        assert_eq!(calls.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn results_and_failures_are_cached() {
        let (svc, calls) = service(Ok(PNG.to_vec()));
        let url = "https://example.com/a.png";
        svc.remember([url]);
        let a = svc.fetch(url).await.expect("first");
        let b = svc.fetch(url).await.expect("cached");
        assert_eq!(a, b);
        assert_eq!(calls.load(Ordering::SeqCst), 1);

        let (svc, calls) = service(Ok(b"<html/>".to_vec()));
        svc.remember([url]);
        assert_eq!(svc.fetch(url).await, Err(LogoFailure::NotAnImage));
        assert!(svc.fetch(url).await.is_err());
        assert_eq!(
            calls.load(Ordering::SeqCst),
            1,
            "a failure isn't retried at once"
        );
    }

    #[tokio::test]
    async fn fetch_errors_map_to_one_message() {
        let (svc, _) = service(Err(LogoFailure::TooLarge));
        let url = "https://example.com/big.png";
        svc.remember([url]);
        let err = fetch_logo_service(&svc, url).await.expect_err("too large");
        assert_eq!(err.message, "Couldn't load this logo.");
    }

    #[test]
    fn remembered_urls_are_bounded() {
        let (svc, _) = service(Ok(PNG.to_vec()));
        let urls: Vec<String> = (0..URL_CAPACITY + 10)
            .map(|i| format!("https://example.com/{i}.png"))
            .collect();
        svc.remember(urls.iter().map(String::as_str));
        assert!(!svc.is_remembered(&urls[0]));
        assert!(svc.is_remembered(&urls[URL_CAPACITY + 9]));
        assert_eq!(svc.urls.lock().expect("lock").order.len(), URL_CAPACITY);
    }

    #[test]
    fn cache_is_bounded_by_bytes() {
        let mut cache = Cache::default();
        let big: Arc<str> = "x".repeat(CACHE_BYTES / 2 + 1).into();
        cache.insert("a".into(), Cached::Ok(big.clone()));
        cache.insert("b".into(), Cached::Ok(big));
        assert!(!cache.map.contains_key("a"));
        assert!(cache.map.contains_key("b"));
        assert!(cache.bytes <= CACHE_BYTES);
    }

    #[test]
    fn screener_rows_remember_logo_columns_only() {
        use crate::clearstreet::models::{FieldRef, ScreenerColumn};
        let col = |name: &str, value: &str| ScreenerColumn {
            name: name.into(),
            field: FieldRef {
                name: name.into(),
                period: None,
                lookback: None,
                value_type: None,
            },
            format: None,
            value: Some(value.into()),
        };
        let rows = vec![vec![
            col("symbol", "https://example.com/not-a-logo.png"),
            col("logo_url", "https://example.com/aapl.png"),
        ]];
        let (svc, _) = service(Ok(PNG.to_vec()));
        svc.remember_screener_rows(&rows);
        assert!(svc.is_remembered("https://example.com/aapl.png"));
        assert!(!svc.is_remembered("https://example.com/not-a-logo.png"));
    }
}
