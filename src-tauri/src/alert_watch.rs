//! Android: watch price alerts in the background (ANDROID_PLAN A3, §4).
//!
//! ClearStreet has no push messages, so the app keeps polling quotes for alerts itself.
//! Android freezes an app that is off screen unless it runs a **foreground service**, which
//! shows a permanent notification (`AlertService.kt`). It runs while the setting "Watch
//! price alerts in the background" (`trayMode`, the phone's tray mode) is on. While it runs
//! and no InvestPro screen is visible, only the market clock and the alert quotes are
//! polled (`PollerHub::set_hidden_quotes_only`); live trading is off (`screens.rs`).
//!
//! Android refuses to start such a service from the background, so it is started while a
//! screen is visible: at launch, when the setting goes on, and when the app comes back on
//! screen after Android stopped it.
//!
//! The state the Alerts screen shows (`get_alert_watch`, `alert-watch-changed`) is honest:
//! `watching` only once the service has really started, `stopped` when Android stopped it
//! (or refused to start it) while the setting is still on. Only `watching` keeps the
//! pollers going in the background.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::Serialize;

use crate::pollers::PollerHub;

/// Where background alert watching stands (IPC.md `AlertWatch`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WatchState {
    /// The setting is off (always, on desktop: tray mode is separate).
    Off,
    /// The setting is on; the service was asked to start and hasn't said it runs yet.
    Starting,
    /// The service runs: alerts are checked while InvestPro is off screen.
    Watching,
    /// The setting is on, but Android stopped the service or refused to start it.
    Stopped,
}

/// `get_alert_watch` and the `alert-watch-changed` payload.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertWatchStatus {
    pub state: WatchState,
}

/// What to ask the service after a change.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Start,
    Stop,
    Nothing,
}

pub type WatchEmitter = Arc<dyn Fn(AlertWatchStatus) + Send + Sync>;

pub struct AlertWatch {
    state: Mutex<WatchState>,
    hub: Arc<PollerHub>,
    emit: WatchEmitter,
}

impl AlertWatch {
    pub fn new(hub: Arc<PollerHub>, emit: WatchEmitter) -> Self {
        Self {
            state: Mutex::new(WatchState::Off),
            hub,
            emit,
        }
    }

    fn lock(&self) -> MutexGuard<'_, WatchState> {
        // A poisoned lock still holds a whole state.
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn status(&self) -> AlertWatchStatus {
        AlertWatchStatus {
            state: *self.lock(),
        }
    }

    fn set(&self, st: &mut WatchState, next: WatchState) {
        if *st == next {
            return;
        }
        *st = next;
        // Only a running service keeps the pollers going off screen.
        self.hub.set_tray_mode(next == WatchState::Watching);
        (self.emit)(AlertWatchStatus { state: next });
    }

    /// The setting is `on` (at launch, or after a settings change). A stopped service is
    /// started again; one that is starting or running is left alone.
    pub fn set_wanted(&self, on: bool) -> Action {
        let mut st = self.lock();
        match (on, *st) {
            (false, WatchState::Off) => Action::Nothing,
            (false, _) => {
                self.set(&mut st, WatchState::Off);
                Action::Stop
            }
            (true, WatchState::Starting | WatchState::Watching) => Action::Nothing,
            (true, WatchState::Off | WatchState::Stopped) => {
                self.set(&mut st, WatchState::Starting);
                Action::Start
            }
        }
    }

    /// The app came back on screen: if Android stopped the service, try again (it can only
    /// be started while a screen is visible).
    pub fn on_screen(&self) -> Action {
        let mut st = self.lock();
        if *st == WatchState::Stopped {
            self.set(&mut st, WatchState::Starting);
            Action::Start
        } else {
            Action::Nothing
        }
    }

    /// The service says it runs. If the setting went off meanwhile, it must stop.
    pub fn service_started(&self) -> Action {
        let mut st = self.lock();
        if *st == WatchState::Off {
            return Action::Stop;
        }
        self.set(&mut st, WatchState::Watching);
        Action::Nothing
    }

    /// The service stopped, or couldn't be started. With the setting still on, that is
    /// `Stopped`: alerts are not being watched off screen, and the app says so.
    pub fn service_stopped(&self) {
        let mut st = self.lock();
        if *st != WatchState::Off {
            self.set(&mut st, WatchState::Stopped);
        }
    }

    /// "Stop" in the notification: the user turned watching off. The caller saves the
    /// setting as off too.
    pub fn stop_tapped(&self) {
        let mut st = self.lock();
        self.set(&mut st, WatchState::Off);
    }
}

#[cfg(target_os = "android")]
pub use android::{apply, attach, on_screen, plugin};

#[cfg(target_os = "android")]
mod android {
    use std::ffi::c_void;
    use std::sync::OnceLock;

    use tauri::plugin::{PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager as _, Wry};

    use super::Action;
    use crate::settings::SettingsPatch;
    use crate::state::AppState;

    /// The Kotlin side (`AlertWatchPlugin.kt`): `start` and `stop` the service.
    struct Service(PluginHandle<Wry>);

    static APP: OnceLock<AppHandle> = OnceLock::new();

    /// Registers the Kotlin plugin. It has no commands of its own: the webview can't reach
    /// it, only Rust can (`apply`).
    pub fn plugin() -> TauriPlugin<Wry> {
        tauri::plugin::Builder::new("alert-watch")
            .setup(|app, api| {
                let handle =
                    api.register_android_plugin("com.investpro.app", "AlertWatchPlugin")?;
                app.manage(Service(handle));
                Ok(())
            })
            .build()
    }

    /// Call once [`AppState`] is managed: starts the service if the setting is on.
    pub fn attach(app: AppHandle) {
        let _ = APP.set(app.clone());
        if let Some(state) = app.try_state::<AppState>() {
            let on = state.settings.get().tray_mode;
            apply(&app, state.alert_watch.set_wanted(on));
        }
    }

    /// An InvestPro screen became visible (`screens.rs`).
    pub fn on_screen() {
        if let Some(app) = APP.get()
            && let Some(state) = app.try_state::<AppState>()
        {
            apply(app, state.alert_watch.on_screen());
        }
    }

    /// Asks the service to start or stop. The plugin call waits for the Kotlin side, so it
    /// runs off the async runtime. A refused start counts as stopped (honest status).
    pub fn apply(app: &AppHandle, action: Action) {
        let command = match action {
            Action::Start => "start",
            Action::Stop => "stop",
            Action::Nothing => return,
        };
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let Some(service) = app.try_state::<Service>() else {
                tracing::warn!("alert watch plugin isn't registered");
                return;
            };
            if let Err(e) = service.0.run_mobile_plugin::<()>(command, ()) {
                tracing::warn!(error = %e, command, "alert watch service call failed");
                if action == Action::Start
                    && let Some(state) = app.try_state::<AppState>()
                {
                    state.alert_watch.service_stopped();
                }
            }
        });
    }

    fn with_state(f: impl FnOnce(&AppHandle, &AppState)) {
        if let Some(app) = APP.get()
            && let Some(state) = app.try_state::<AppState>()
        {
            f(app, &state);
        }
    }

    // The names are fixed by JNI: package, class and method of `AlertWatch.kt`.
    // SAFETY (`no_mangle`): no other function has these names. The two pointers are JNI's
    // environment and class; they are never used.
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_AlertWatch_serviceStarted(
        _env: *mut c_void,
        _class: *mut c_void,
    ) {
        with_state(|app, state| apply(app, state.alert_watch.service_started()));
    }

    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_AlertWatch_serviceStopped(
        _env: *mut c_void,
        _class: *mut c_void,
    ) {
        with_state(|_, state| state.alert_watch.service_stopped());
    }

    /// "Stop" in the notification: watching goes off and the setting is saved as off.
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_AlertWatch_stopTapped(
        _env: *mut c_void,
        _class: *mut c_void,
    ) {
        with_state(|_, state| {
            state.alert_watch.stop_tapped();
            let settings = state.settings.clone();
            // Saving writes settings.json: off the async runtime.
            tauri::async_runtime::spawn_blocking(move || {
                let patch = SettingsPatch {
                    tray_mode: Some(false),
                    ..SettingsPatch::default()
                };
                if let Err(e) = settings.update(&patch) {
                    tracing::warn!(error = %e.message, "couldn't save watching alerts as off");
                }
            });
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn watch() -> (AlertWatch, Arc<PollerHub>, Arc<Mutex<Vec<WatchState>>>) {
        let hub = Arc::new(PollerHub::new(Arc::new(|_| {})));
        hub.set_hidden_quotes_only(true);
        hub.set_window_hidden(true);
        let seen = Arc::new(Mutex::new(Vec::new()));
        let rec = seen.clone();
        let w = AlertWatch::new(
            hub.clone(),
            Arc::new(move |s| rec.lock().unwrap().push(s.state)),
        );
        (w, hub, seen)
    }

    #[test]
    fn a3_watching_only_once_the_service_says_it_runs() {
        let (w, hub, seen) = watch();
        assert_eq!(w.status().state, WatchState::Off);
        assert_eq!(w.set_wanted(true), Action::Start);
        assert_eq!(w.status().state, WatchState::Starting);
        assert!(!hub.runs_hidden(), "not polling in the background yet");
        assert_eq!(w.service_started(), Action::Nothing);
        assert_eq!(w.status().state, WatchState::Watching);
        assert!(hub.runs_hidden());
        assert_eq!(
            *seen.lock().unwrap(),
            [WatchState::Starting, WatchState::Watching]
        );
    }

    #[test]
    fn a3_android_stopping_the_service_is_reported_and_retried_on_screen() {
        let (w, hub, _) = watch();
        w.set_wanted(true);
        w.service_started();
        w.service_stopped();
        assert_eq!(w.status().state, WatchState::Stopped);
        assert!(!hub.runs_hidden(), "nothing keeps the app awake now");
        assert_eq!(w.on_screen(), Action::Start);
        assert_eq!(w.status().state, WatchState::Starting);
        // Coming back while it runs does nothing.
        w.service_started();
        assert_eq!(w.on_screen(), Action::Nothing);
    }

    #[test]
    fn a3_a_refused_start_is_stopped_not_watching() {
        let (w, _, _) = watch();
        w.set_wanted(true);
        w.service_stopped();
        assert_eq!(w.status().state, WatchState::Stopped);
        // Saving another setting while stopped tries again.
        assert_eq!(w.set_wanted(true), Action::Start);
    }

    #[test]
    fn a3_turning_the_setting_off_stops_the_service() {
        let (w, hub, _) = watch();
        w.set_wanted(true);
        w.service_started();
        assert_eq!(w.set_wanted(false), Action::Stop);
        assert_eq!(w.status().state, WatchState::Off);
        assert!(!hub.runs_hidden());
        // Its stop report then changes nothing; off stays off.
        w.service_stopped();
        assert_eq!(w.status().state, WatchState::Off);
        assert_eq!(w.on_screen(), Action::Nothing);
        assert_eq!(w.set_wanted(false), Action::Nothing);
    }

    #[test]
    fn a3_a_service_that_starts_after_the_setting_went_off_is_stopped() {
        let (w, _, _) = watch();
        w.set_wanted(true);
        w.set_wanted(false);
        assert_eq!(w.service_started(), Action::Stop);
        assert_eq!(w.status().state, WatchState::Off);
    }

    #[test]
    fn a3_stop_in_the_notification_turns_watching_off() {
        let (w, hub, seen) = watch();
        w.set_wanted(true);
        w.service_started();
        w.stop_tapped();
        w.service_stopped();
        assert_eq!(w.status().state, WatchState::Off);
        assert!(!hub.runs_hidden());
        assert_eq!(seen.lock().unwrap().last(), Some(&WatchState::Off));
    }

    /// The Kotlin side must match the names Rust uses, or the service would start and stop
    /// with no error and no honest status (and the release build would drop the plugin).
    #[test]
    fn a3_the_android_service_is_declared_and_reports_to_rust() {
        macro_rules! android {
            ($path:literal) => {
                include_str!(concat!("../gen/android/app/src/main/", $path))
            };
        }
        let manifest = android!("AndroidManifest.xml").replace("\r\n", "\n");
        for permission in ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_SPECIAL_USE"] {
            assert!(manifest.contains(&format!(
                "<uses-permission android:name=\"android.permission.{permission}\" />"
            )));
        }
        assert!(manifest.contains(
            "android:name=\".AlertService\"\n            android:exported=\"false\"\n            android:stopWithTask=\"true\"\n            android:foregroundServiceType=\"specialUse\">"
        ));
        assert!(manifest.contains("android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"));

        let jni = android!("java/com/investpro/app/AlertWatch.kt");
        assert!(jni.contains("package com.investpro.app"));
        assert!(jni.contains("object AlertWatch"));
        for method in ["serviceStarted", "serviceStopped", "stopTapped"] {
            assert!(jni.contains(&format!("@JvmStatic external fun {method}()")));
        }

        let plugin = android!("java/com/investpro/app/AlertWatchPlugin.kt").replace("\r\n", "\n");
        assert!(plugin.contains("@TauriPlugin\nclass AlertWatchPlugin(private val activity: Activity) : Plugin(activity)"));
        for command in ["start", "stop"] {
            assert!(plugin.contains(&format!("@Command\n  fun {command}(invoke: Invoke)")));
        }

        let service = android!("java/com/investpro/app/AlertService.kt");
        assert!(service.contains("class AlertService : Service()"));
        assert!(service.contains("AlertWatch.stopTapped()"));
        assert!(service.contains("AlertWatch.serviceStarted()"));
        assert!(service.contains("AlertWatch.serviceStopped()"));
        assert!(service.contains("FOREGROUND_SERVICE_TYPE_SPECIAL_USE"));
        // Restarted by Android in a process without the app: stop, never call Rust.
        let service = service.replace("\r\n", "\n");
        assert!(service.contains(
            "if (!AlertWatch.appStarted) {\n      stopSelf()\n      return START_NOT_STICKY"
        ));
        assert!(
            service.contains("if (AlertWatch.appStarted) {\n      AlertWatch.serviceStopped()")
        );
        assert!(plugin.contains("fun start(invoke: Invoke) {\n    AlertWatch.appStarted = true"));
        assert!(jni.contains("@Volatile var appStarted = false"));
        // Never restarted without the app: Rust wouldn't be there to check prices.
        assert!(!service.contains("START_STICKY"));
    }

    #[test]
    fn status_serialises_as_ipc_md_says() {
        let v = serde_json::to_value(AlertWatchStatus {
            state: WatchState::Watching,
        })
        .unwrap();
        assert_eq!(v, serde_json::json!({ "state": "watching" }));
    }
}
