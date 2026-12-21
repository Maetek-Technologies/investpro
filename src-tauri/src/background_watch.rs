//! Android (ANDROID_PLAN A3-03): price alerts keep being watched after InvestPro is closed
//! (swiped from the recent apps, or Back on the first screen).
//!
//! Closing the app ends its process, so the alert-watch service (`AlertService.kt`) runs in
//! a process of its own (`:watch`). While the app runs, the app watches (`alert_watch.rs`)
//! and the service only holds the notification. When the app's process goes away the
//! service starts this watcher in its own process: the saved key, the alert rules in the
//! database and the quote and clock pollers, nothing else. It has no session, no account
//! and no screen; it can't send orders (every guarded request is refused before it is
//! sent, and it never builds one). When the app comes back it binds to the service, which
//! stops this watcher first, and the app reads the rules again (fires recorded here turned
//! "once" rules off).
//!
//! Kotlin pulls what to show (`BackgroundWatch.nextNote`) and posts the notifications:
//! Rust never calls into Java from its own threads.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, PoisonError};

use crate::alerts::{self, AlertDeliver, AlertService};
use crate::clearstreet::ClearStreetApi;
use crate::clearstreet::client::UnauthorizedHook;
use crate::db::Db;
use crate::pollers::PollerHub;
use crate::pollers::quotes::{QuoteSubscriptions, register_quote_poller};

/// What the watcher hands to Kotlin.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Note {
    /// Post this notification.
    Show { title: String, body: String },
    /// The watcher stopped (asked to, or on its own); nothing more will come.
    Ended,
}

impl Note {
    /// `title` and `body` on two lines (the body may have more), for `nextNote`.
    pub fn as_lines(&self) -> Option<String> {
        match self {
            Note::Show { title, body } => Some(format!("{title}\n{body}")),
            Note::Ended => None,
        }
    }
}

struct Ender {
    hub: Arc<PollerHub>,
    notes: Mutex<Sender<Note>>,
    ended: AtomicBool,
    notify: bool,
}

impl Ender {
    fn send(&self, note: Note) {
        let notes = self.notes.lock().unwrap_or_else(PoisonError::into_inner);
        // Kotlin stopped reading: nobody to tell.
        let _ = notes.send(note);
    }

    /// Stops polling once; `why` is shown first (if alert notifications are on).
    fn end(&self, why: Option<&str>) {
        if self.ended.swap(true, Ordering::SeqCst) {
            return;
        }
        self.hub.pause_all();
        if let Some(body) = why
            && self.notify
        {
            self.send(Note::Show {
                title: alerts::PAUSED_TITLE.to_string(),
                body: body.to_string(),
            });
        }
        self.send(Note::Ended);
    }
}

/// The running watcher. Dropping it (after [`BackgroundWatch::stop`]) ends its pollers.
pub struct BackgroundWatch {
    ender: Arc<Ender>,
    _alerts: Arc<AlertService>,
    _hub: Arc<PollerHub>,
}

impl BackgroundWatch {
    /// Starts watching the enabled price rules in `db`: the market clock every minute and
    /// the alert quotes every 15 s while the market is open (60 s closed). `notify`:
    /// the "Show a notification when an alert fires" setting. A fire is recorded in the
    /// database either way.
    pub fn start(
        api: Arc<dyn ClearStreetApi>,
        db: Arc<Db>,
        notify: bool,
        notes: Sender<Note>,
    ) -> Self {
        let hub = Arc::new(PollerHub::new(Arc::new(|_| {})));
        // The same pacing as the app off screen with watching on (pollers/mod.rs).
        hub.set_hidden_quotes_only(true);
        hub.set_tray_mode(true);
        hub.set_window_hidden(true);
        let subs = Arc::new(QuoteSubscriptions::new());
        subs.set_slow_in_background(true);
        subs.set_alerts_only(true);

        let ender = Arc::new(Ender {
            hub: hub.clone(),
            notes: Mutex::new(notes),
            ended: AtomicBool::new(false),
            notify,
        });
        let deliver_to = ender.clone();
        let deliver: AlertDeliver = Arc::new(move |event| {
            if deliver_to.notify {
                deliver_to.send(Note::Show {
                    title: alerts::NOTIFICATION_TITLE.to_string(),
                    body: event.message.clone(),
                });
            }
        });
        let alerts = Arc::new(AlertService::load(db, deliver, subs.clone(), hub.clone()));
        alerts.watch_prices_only();

        crate::pollers::clock::register_clock_poller(hub.clone(), api.clone(), Arc::new(|_| {}));
        let on_quotes = alerts.clone();
        register_quote_poller(
            &hub,
            api,
            subs,
            Arc::new(move |event| {
                on_quotes.on_market_data(&event.snapshots);
            }),
        );
        Self {
            ender,
            _alerts: alerts,
            _hub: hub,
        }
    }

    /// For the HTTP client: a 401 ends watching with "Alerts paused: reconnect InvestPro".
    pub fn on_unauthorized(&self) -> UnauthorizedHook {
        let ender = self.ender.clone();
        Arc::new(move || ender.end(Some(alerts::PAUSED_MESSAGE)))
    }

    /// The app is back (or the service is stopping): stop quietly.
    pub fn stop(&self) {
        self.ender.end(None);
    }
}

#[cfg(target_os = "android")]
mod android {
    //! The `:watch` process side: `BackgroundWatch.kt` calls these.

    use std::path::{Path, PathBuf};
    use std::sync::mpsc::{Receiver, channel};
    use std::sync::{Arc, Mutex, OnceLock, PoisonError};

    use secrecy::SecretString;
    use tauri::tao::platform::android::prelude::{JClass, JNIEnv, JString, jni};

    use super::{BackgroundWatch, Note};
    use crate::clearstreet::{HttpClient, RateLimiter};
    use crate::error::AppError;
    use crate::keystore::KeyBackend;
    use crate::{config, db, settings};

    static RUNNING: Mutex<Option<BackgroundWatch>> = Mutex::new(None);
    /// Read by `nextNote` only (it blocks while holding it).
    static NOTES: Mutex<Option<Receiver<Note>>> = Mutex::new(None);
    static LOG: OnceLock<Option<tracing_appender::non_blocking::WorkerGuard>> = OnceLock::new();

    /// Refused before any guarded (order-changing) request is sent: this process never
    /// trades.
    const MSG_NO_ORDERS: &str = "Orders can't be sent while InvestPro is closed.";

    fn saved_key(data_dir: &Path) -> Option<SecretString> {
        match KeyBackend::detect(data_dir) {
            KeyBackend::Store(store) => match store.load() {
                Ok(key) => key,
                Err(e) => {
                    tracing::warn!(error = %e.message, "background watch couldn't read the key");
                    None
                }
            },
            // Linux only (encrypted file); never on Android.
            KeyBackend::File(_) => None,
        }
    }

    fn notify_setting(data_dir: &Path) -> bool {
        let stored = std::fs::read_to_string(data_dir.join(settings::SETTINGS_FILE))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        settings::from_stored(&stored).notifications_alerts
    }

    fn start(data_dir: PathBuf) -> Result<(), AppError> {
        LOG.get_or_init(|| crate::logging::init(&data_dir.join("logs")).ok());
        stop();
        let key = saved_key(&data_dir).ok_or_else(|| AppError::internal("no saved key"))?;
        let db = Arc::new(db::open(&data_dir.join(config::DB_FILE))?);
        let key = Arc::new(key);
        let api = Arc::new(HttpClient::new(
            config::BASE_URL,
            Arc::new(move || Some((*key).clone())),
            Arc::new(RateLimiter::default()),
        )?);
        api.set_guarded_precheck(Arc::new(|| Err(AppError::internal(MSG_NO_ORDERS))));
        let (tx, rx) = channel();
        // Pollers spawn on the current runtime: start inside Tauri's (no app here).
        let watch = tauri::async_runtime::block_on(async {
            BackgroundWatch::start(api.clone(), db, notify_setting(&data_dir), tx)
        });
        api.set_on_unauthorized(watch.on_unauthorized());
        *NOTES.lock().unwrap_or_else(PoisonError::into_inner) = Some(rx);
        *RUNNING.lock().unwrap_or_else(PoisonError::into_inner) = Some(watch);
        tracing::info!("watching price alerts with InvestPro closed");
        Ok(())
    }

    fn stop() {
        if let Some(watch) = RUNNING
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
        {
            watch.stop();
            tracing::info!("stopped watching price alerts in the watch process");
        }
    }

    // The names are fixed by JNI: package, class and method of `BackgroundWatch.kt`.
    // SAFETY (`no_mangle`): no other function has these names.

    /// `start(dataDir)`: true when watching started (false: no saved key, or no database).
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_BackgroundWatch_start<'l>(
        mut env: JNIEnv<'l>,
        _class: JClass<'l>,
        data_dir: JString<'l>,
    ) -> jni::sys::jboolean {
        let dir: String = match env.get_string(&data_dir) {
            Ok(s) => s.into(),
            Err(_) => return jni::sys::JNI_FALSE,
        };
        match start(PathBuf::from(dir)) {
            Ok(()) => jni::sys::JNI_TRUE,
            Err(e) => {
                tracing::warn!(error = %e.message, "background watch didn't start");
                jni::sys::JNI_FALSE
            }
        }
    }

    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_BackgroundWatch_stop<'l>(
        _env: JNIEnv<'l>,
        _class: JClass<'l>,
    ) {
        stop();
    }

    /// `nextNote()`: blocks until there is something to post ("title\nbody"); null once
    /// the watcher ended.
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_BackgroundWatch_nextNote<'l>(
        env: JNIEnv<'l>,
        _class: JClass<'l>,
    ) -> jni::sys::jstring {
        let mut notes = NOTES.lock().unwrap_or_else(PoisonError::into_inner);
        let next = notes.as_ref().and_then(|rx| rx.recv().ok());
        let lines = next.as_ref().and_then(Note::as_lines);
        if lines.is_none() {
            // Ended: later calls return at once.
            *notes = None;
        }
        drop(notes);
        match lines.map(|l| env.new_string(l)) {
            Some(Ok(s)) => s.into_raw(),
            _ => std::ptr::null_mut(),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::channel;
    use std::time::Duration;

    use serde_json::json;

    use super::*;
    use crate::alerts::AlertRuleInput;
    use crate::testing::fake_api::{FakeApi, market_hours_open};

    const AAPL: &str = "a1a2a3a4-b1b2-c1c2-d1d2-d3d4d5d6d7d8";

    fn snapshot(price: &str) -> serde_json::Value {
        json!({
            "instrument_id": AAPL,
            "symbol": "AAPL",
            "session": { "ohlv_applicable": true, "previous_close": "200.00" },
            "last_trade": { "price": price, "size": 100 },
            "short_sale_restricted": false,
        })
    }

    fn rule(db: &Arc<Db>, value: &str) {
        let svc = AlertService::load(
            db.clone(),
            Arc::new(|_| {}),
            Arc::new(QuoteSubscriptions::new()),
            Arc::new(PollerHub::new_paused(Arc::new(|_| {}))),
        );
        let input: AlertRuleInput = serde_json::from_value(json!({
            "instrumentId": AAPL,
            "symbol": "AAPL",
            "kind": "price_above",
            "value": value,
            "repeat": "once",
        }))
        .expect("input");
        svc.save(&input, chrono::Utc::now()).expect("save");
    }

    async fn advance(d: Duration) {
        tokio::time::advance(d).await;
        for _ in 0..20 {
            tokio::task::yield_now().await;
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a3_03_fires_from_the_database_rules_and_paces_at_15_s() {
        let db = Arc::new(Db::open_in_memory().expect("db"));
        rule(&db, "300.00");
        let api = Arc::new(
            FakeApi::new()
                .with_market_hours(market_hours_open())
                .with_snapshots(vec![snapshot("290.00")]),
        );
        let (tx, rx) = channel();
        let watch = BackgroundWatch::start(api.clone(), db.clone(), true, tx);
        advance(Duration::from_secs(1)).await;
        assert!(rx.try_recv().is_err(), "below the line: nothing");
        let first = api.gets_to("/v1/market-data/snapshot");
        assert!(first >= 1);
        advance(Duration::from_secs(14)).await;
        assert_eq!(
            api.gets_to("/v1/market-data/snapshot"),
            first,
            "not every 3 s"
        );

        api.set_snapshots(vec![snapshot("310.00")]);
        advance(Duration::from_secs(2)).await;
        // The fire is recorded off the runtime; give it a moment.
        let note = rx.recv_timeout(Duration::from_secs(5)).expect("fired");
        assert_eq!(
            note,
            Note::Show {
                title: "InvestPro alert".into(),
                body: "AAPL is at 310.00, above 300.00.".into(),
            }
        );
        assert_eq!(
            note.as_lines().as_deref(),
            Some("InvestPro alert\nAAPL is at 310.00, above 300.00.")
        );
        // Recorded: the app reads it when it comes back.
        let rules = crate::db::list_alerts(&db).expect("rules");
        assert!(!rules[0].enabled);
        // Nothing here ever trades: only the clock and quotes were asked for.
        for call in api.calls() {
            assert_eq!(call.method, reqwest::Method::GET, "{}", call.path);
            assert!(!call.guarded);
        }

        watch.stop();
        assert_eq!(rx.recv_timeout(Duration::from_secs(1)), Ok(Note::Ended));
        let after = api.calls().len();
        advance(Duration::from_secs(120)).await;
        assert_eq!(api.calls().len(), after, "stopped polling");
    }

    #[tokio::test(start_paused = true)]
    async fn a3_03_a_401_ends_watching_with_a_reconnect_note() {
        let db = Arc::new(Db::open_in_memory().expect("db"));
        rule(&db, "300.00");
        let api = Arc::new(FakeApi::new().with_snapshots(vec![snapshot("290.00")]));
        let (tx, rx) = channel();
        let watch = BackgroundWatch::start(api, db, true, tx);
        (watch.on_unauthorized())();
        (watch.on_unauthorized())();
        assert_eq!(
            rx.recv_timeout(Duration::from_secs(1)),
            Ok(Note::Show {
                title: "InvestPro".into(),
                body: "Alerts paused: reconnect InvestPro".into(),
            })
        );
        assert_eq!(rx.recv_timeout(Duration::from_secs(1)), Ok(Note::Ended));
        assert!(rx.try_recv().is_err(), "ended once");
        watch.stop();
        assert!(rx.try_recv().is_err());
    }

    #[tokio::test(start_paused = true)]
    async fn a3_03_notifications_off_records_but_shows_nothing() {
        let db = Arc::new(Db::open_in_memory().expect("db"));
        rule(&db, "300.00");
        let api = Arc::new(
            FakeApi::new()
                .with_market_hours(market_hours_open())
                .with_snapshots(vec![snapshot("310.00")]),
        );
        let (tx, rx) = channel();
        let watch = BackgroundWatch::start(api, db.clone(), false, tx);
        advance(Duration::from_secs(1)).await;
        for _ in 0..50 {
            if !crate::db::list_alerts(&db).expect("rules")[0].enabled {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert!(!crate::db::list_alerts(&db).expect("rules")[0].enabled);
        (watch.on_unauthorized())();
        assert_eq!(rx.recv_timeout(Duration::from_secs(1)), Ok(Note::Ended));
    }
}
