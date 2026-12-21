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
//! (or refused to start it) while the setting is still on, `no_notifications` while
//! InvestPro may not post notifications (A3-02: the service isn't started then, since an
//! alert it finds couldn't reach anyone). Only `watching` keeps the pollers going in the
//! background. Permission is asked for when the setting goes on and when the first alert is
//! saved, never at launch; it is read again each time the app comes back on screen.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};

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
    /// The setting is on, but InvestPro may not post notifications, so nothing is watched.
    NoNotifications,
}

/// Whether InvestPro may post notifications (Android 13+ asks; always allowed on desktop).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Notifications {
    Allowed,
    /// Refused (once or for good), or turned off in Android settings.
    Denied,
    /// Never asked yet.
    NotAsked,
}

/// `get_alert_watch` and the `alert-watch-changed` payload.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertWatchStatus {
    pub state: WatchState,
    pub notifications: Notifications,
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
    inner: Mutex<AlertWatchStatus>,
    hub: Arc<PollerHub>,
    emit: WatchEmitter,
}

impl AlertWatch {
    /// `notifications`: `Allowed` on desktop; on Android `NotAsked` until it is read.
    pub fn new(hub: Arc<PollerHub>, notifications: Notifications, emit: WatchEmitter) -> Self {
        Self {
            inner: Mutex::new(AlertWatchStatus {
                state: WatchState::Off,
                notifications,
            }),
            hub,
            emit,
        }
    }

    fn lock(&self) -> MutexGuard<'_, AlertWatchStatus> {
        // A poisoned lock still holds a whole state.
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn status(&self) -> AlertWatchStatus {
        *self.lock()
    }

    fn set(&self, st: &mut AlertWatchStatus, state: WatchState) {
        if st.state == state {
            return;
        }
        st.state = state;
        // Only a running service keeps the pollers going off screen.
        self.hub.set_tray_mode(state == WatchState::Watching);
        (self.emit)(*st);
    }

    /// The setting is `on` (at launch, or after a settings change). A stopped service is
    /// started again; one that is starting or running is left alone. Without notification
    /// permission nothing starts.
    pub fn set_wanted(&self, on: bool) -> Action {
        let mut st = self.lock();
        match (on, st.state) {
            (false, WatchState::Off) => Action::Nothing,
            (false, _) => {
                self.set(&mut st, WatchState::Off);
                Action::Stop
            }
            (true, _) if st.notifications != Notifications::Allowed => {
                self.set(&mut st, WatchState::NoNotifications);
                Action::Nothing
            }
            (true, WatchState::Starting | WatchState::Watching) => Action::Nothing,
            (true, WatchState::Off | WatchState::Stopped | WatchState::NoNotifications) => {
                self.set(&mut st, WatchState::Starting);
                Action::Start
            }
        }
    }

    /// The notification permission was read or answered. Losing it stops the service;
    /// getting it starts one the setting asked for.
    pub fn set_notifications(&self, notifications: Notifications) -> Action {
        let mut st = self.lock();
        if st.notifications == notifications {
            return Action::Nothing;
        }
        st.notifications = notifications;
        match (notifications, st.state) {
            (
                Notifications::Denied | Notifications::NotAsked,
                WatchState::Starting | WatchState::Watching | WatchState::Stopped,
            ) => {
                self.set(&mut st, WatchState::NoNotifications);
                Action::Stop
            }
            (Notifications::Allowed, WatchState::NoNotifications) => {
                self.set(&mut st, WatchState::Starting);
                Action::Start
            }
            _ => {
                (self.emit)(*st);
                Action::Nothing
            }
        }
    }

    /// The app came back on screen: if Android stopped the service, try again (it can only
    /// be started while a screen is visible).
    pub fn on_screen(&self) -> Action {
        let mut st = self.lock();
        if st.state == WatchState::Stopped {
            self.set(&mut st, WatchState::Starting);
            Action::Start
        } else {
            Action::Nothing
        }
    }

    /// The service says it runs. If the setting went off (or the permission went away)
    /// meanwhile, it must stop.
    pub fn service_started(&self) -> Action {
        let mut st = self.lock();
        if matches!(st.state, WatchState::Off | WatchState::NoNotifications) {
            return Action::Stop;
        }
        self.set(&mut st, WatchState::Watching);
        Action::Nothing
    }

    /// The service stopped, or couldn't be started. With the setting still on, that is
    /// `Stopped`: alerts are not being watched off screen, and the app says so.
    pub fn service_stopped(&self) {
        let mut st = self.lock();
        if matches!(st.state, WatchState::Starting | WatchState::Watching) {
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
pub use android::{
    apply, ask_before_watching, ask_for_first_alert, attach, on_screen, open_settings, plugin,
};

#[cfg(target_os = "android")]
mod android {
    use std::ffi::c_void;
    use std::sync::OnceLock;

    use tauri::plugin::{PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager as _, Wry};

    use tauri_plugin_notification::NotificationExt as _;

    use super::{Action, Notifications};
    use crate::error::AppError;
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

    /// Call once [`AppState`] is managed: reads the notification permission (never asks),
    /// then starts the service if the setting is on (unless "Stop" was tapped while the app
    /// was closed: then the setting is saved off).
    pub fn attach(app: AppHandle) {
        let _ = APP.set(app.clone());
        tauri::async_runtime::spawn_blocking(move || {
            if let Some(state) = app.try_state::<AppState>() {
                if stop_tapped_while_closed(&app) {
                    save_off(&state);
                }
                apply(&app, state.alert_watch.set_notifications(read(&app)));
                let on = state.settings.get().tray_mode;
                apply(&app, state.alert_watch.set_wanted(on));
            }
        });
    }

    #[derive(serde::Deserialize)]
    struct StopTapped {
        tapped: bool,
    }

    /// `AlertWatchPlugin.takeStopTapped`: true once after "Stop" was tapped with the app
    /// closed. Blocking.
    fn stop_tapped_while_closed(app: &AppHandle) -> bool {
        let answer = app.try_state::<Service>().map(|service| {
            service
                .0
                .run_mobile_plugin::<StopTapped>("takeStopTapped", ())
        });
        match answer {
            Some(Ok(a)) => a.tapped,
            Some(Err(e)) => {
                tracing::warn!(error = %e, "couldn't read whether Stop was tapped");
                false
            }
            None => false,
        }
    }

    /// Saves "Watch price alerts in the background" as off (blocking: writes settings.json).
    fn save_off(state: &AppState) {
        let patch = SettingsPatch {
            tray_mode: Some(false),
            ..SettingsPatch::default()
        };
        if let Err(e) = state.settings.update(&patch) {
            tracing::warn!(error = %e.message, "couldn't save watching alerts as off");
        }
    }

    /// An InvestPro screen became visible (`screens.rs`, on the main thread: the plugin
    /// calls wait for it, so they run elsewhere). The permission may have changed in
    /// Android settings meanwhile.
    pub fn on_screen() {
        let Some(app) = APP.get().cloned() else {
            return;
        };
        tauri::async_runtime::spawn_blocking(move || {
            if let Some(state) = app.try_state::<AppState>() {
                apply(&app, state.alert_watch.set_notifications(read(&app)));
                apply(&app, state.alert_watch.on_screen());
            }
        });
    }

    #[derive(serde::Deserialize)]
    struct NotificationsAnswer {
        notifications: Notifications,
    }

    /// The permission as it is now, without asking (`AlertWatchPlugin.notifications`:
    /// Android's answer, `denied` once Rust has asked). Blocking.
    fn read(app: &AppHandle) -> Notifications {
        let answer = app.try_state::<Service>().map(|service| {
            service
                .0
                .run_mobile_plugin::<NotificationsAnswer>("notifications", ())
        });
        match answer {
            Some(Ok(a)) => a.notifications,
            Some(Err(e)) => {
                tracing::warn!(error = %e, "couldn't read the notification permission");
                Notifications::NotAsked
            }
            None => Notifications::NotAsked,
        }
    }

    /// Asks for the permission unless it is allowed already. `always`: ask even after a
    /// refusal (the user just turned watching on; Android itself stops showing the
    /// question after a second refusal). Otherwise only if never asked. Blocking.
    fn ask(app: &AppHandle, always: bool) -> Notifications {
        let ask = match read(app) {
            Notifications::Allowed => false,
            Notifications::Denied => always,
            Notifications::NotAsked => true,
        };
        if ask {
            if let Some(service) = app.try_state::<Service>()
                && let Err(e) = service.0.run_mobile_plugin::<()>("markAsked", ())
            {
                tracing::warn!(error = %e, "couldn't note the notification question");
            }
            // The notification plugin shows Android's question; its answer is read below.
            if let Err(e) = app.notification().request_permission() {
                tracing::warn!(error = %e, "couldn't ask for the notification permission");
            }
        }
        read(app)
    }

    /// Watching is being turned on (`update_settings`): ask first, so the service only
    /// starts with a way to reach the user.
    pub async fn ask_before_watching(app: &AppHandle) {
        let asker = app.clone();
        match tauri::async_runtime::spawn_blocking(move || ask(&asker, true)).await {
            Ok(n) => {
                if let Some(state) = app.try_state::<AppState>() {
                    apply(app, state.alert_watch.set_notifications(n));
                }
            }
            Err(e) => tracing::warn!(error = %e, "notification permission task failed"),
        }
    }

    /// An alert was saved: the first one asks for the permission (never asked before).
    pub fn ask_for_first_alert(app: &AppHandle) {
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let n = ask(&app, false);
            if let Some(state) = app.try_state::<AppState>() {
                apply(&app, state.alert_watch.set_notifications(n));
            }
        });
    }

    /// `open_notification_settings`: InvestPro's page in Android's notification settings.
    pub async fn open_settings(app: &AppHandle) -> Result<(), AppError> {
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let service = app
                .try_state::<Service>()
                .ok_or_else(|| AppError::internal(MSG_OPEN_SETTINGS))?;
            service
                .0
                .run_mobile_plugin::<()>("openNotificationSettings", ())
                .map_err(|e| AppError::internal_with_cause(MSG_OPEN_SETTINGS, e))
        })
        .await
        .map_err(|e| AppError::internal_with_cause(MSG_OPEN_SETTINGS, e))?
    }

    const MSG_OPEN_SETTINGS: &str = "Couldn't open notification settings.";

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
        with_state(|app, state| {
            state.alert_watch.stop_tapped();
            // Saving writes settings.json: off the async runtime.
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                if let Some(state) = app.try_state::<AppState>() {
                    save_off(&state);
                }
            });
        });
    }

    /// The app bound to the service, which stopped the closed-app watcher first
    /// (`background_watch.rs`): read the alert rules again, as it may have fired some.
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_AlertWatch_tookOver(
        _env: *mut c_void,
        _class: *mut c_void,
    ) {
        with_state(|app, _| {
            let app = app.clone();
            // A database read: off the main thread.
            tauri::async_runtime::spawn_blocking(move || {
                if let Some(state) = app.try_state::<AppState>()
                    && let Err(e) = state.alerts.reload()
                {
                    tracing::warn!(error = %e.message, "couldn't read the alert rules again");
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
            Notifications::Allowed,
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
                include_str!(concat!("../gen/android/app/src/main/", $path)).replace("\r\n", "\n")
            };
        }
        let manifest = android!("AndroidManifest.xml");
        for permission in ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_SPECIAL_USE"] {
            assert!(manifest.contains(&format!(
                "<uses-permission android:name=\"android.permission.{permission}\" />"
            )));
        }
        // A3-03: its own process, so it outlives the app's (closed from the recent apps).
        assert!(manifest.contains(
            "android:name=\".AlertService\"\n            android:exported=\"false\"\n            android:process=\":watch\"\n            android:foregroundServiceType=\"specialUse\">"
        ));
        assert!(!manifest.contains("stopWithTask"));
        assert!(manifest.contains("android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"));

        let jni = android!("java/com/investpro/app/AlertWatch.kt");
        assert!(jni.contains("package com.investpro.app"));
        assert!(jni.contains("object AlertWatch"));
        for method in ["serviceStarted", "serviceStopped", "stopTapped", "tookOver"] {
            assert!(jni.contains(&format!("@JvmStatic external fun {method}()")));
        }

        let plugin = android!("java/com/investpro/app/AlertWatchPlugin.kt");
        assert!(plugin.contains("@TauriPlugin\nclass AlertWatchPlugin(private val activity: Activity) : Plugin(activity)"));
        for command in [
            "start",
            "stop",
            "takeStopTapped",
            "notifications",
            "markAsked",
            "openNotificationSettings",
        ] {
            assert!(plugin.contains(&format!("@Command\n  fun {command}(invoke: Invoke)")));
        }
        // Reports arrive from the service's process by broadcast, to this app only.
        assert!(plugin.contains("ContextCompat.RECEIVER_NOT_EXPORTED"));
        assert!(plugin.contains("AlertService.ACTION_STARTED -> AlertWatch.serviceStarted()"));
        assert!(plugin.contains("AlertService.ACTION_STOPPED -> AlertWatch.serviceStopped()"));
        assert!(plugin.contains("AlertService.ACTION_STOP_TAPPED -> AlertWatch.stopTapped()"));
        assert!(plugin.contains("AlertWatch.tookOver()"));
        // Binding never keeps the service alive by itself: Stop must stop it.
        assert!(plugin.contains("context.bindService(intent(), connection, 0)"));

        let service = android!("java/com/investpro/app/AlertService.kt");
        assert!(service.contains("class AlertService : Service()"));
        assert!(service.contains("setPackage(packageName)"));
        assert!(service.contains("FOREGROUND_SERVICE_TYPE_SPECIAL_USE"));
        // The app bound: the closed-app watcher stops before the app checks prices.
        assert!(service.contains(
            "override fun onBind(intent: Intent?): IBinder {\n    appBound = true\n    stopWatching()"
        ));
        assert!(service.contains("if (!destroyed && foreground && !appBound) startWatching()"));
        // Never restarted by Android with nothing set up to watch.
        assert!(!service.contains("START_STICKY\n") && !service.contains("return START_STICKY"));

        let watcher = android!("java/com/investpro/app/BackgroundWatch.kt");
        for method in [
            "start(dataDir: String): Boolean",
            "stop()",
            "nextNote(): String?",
        ] {
            assert!(watcher.contains(&format!("@JvmStatic external fun {method}")));
        }
        let keyring = include_str!("../gen/android/app/src/main/java/io/crates/keyring/Keyring.kt");
        assert!(keyring.contains("package io.crates.keyring"));
        assert!(keyring.contains("external fun initializeNdkContext(context: Context)"));
    }

    #[test]
    fn a3_02_without_notifications_nothing_is_watched() {
        let (w, hub, _) = watch();
        assert_eq!(
            w.set_notifications(Notifications::NotAsked),
            Action::Nothing
        );
        assert_eq!(w.status().state, WatchState::Off, "off stays off");
        assert_eq!(w.set_wanted(true), Action::Nothing, "no service to start");
        assert_eq!(w.status().state, WatchState::NoNotifications);
        assert!(!hub.runs_hidden());
        // Allowed (asked, or turned on in Android settings): now it starts.
        assert_eq!(w.set_notifications(Notifications::Allowed), Action::Start);
        assert_eq!(w.status().state, WatchState::Starting);
        w.service_started();
        assert_eq!(w.status().state, WatchState::Watching);
    }

    #[test]
    fn a3_02_losing_notifications_stops_the_service() {
        let (w, hub, seen) = watch();
        w.set_wanted(true);
        w.service_started();
        assert_eq!(w.set_notifications(Notifications::Denied), Action::Stop);
        assert_eq!(w.status().state, WatchState::NoNotifications);
        assert!(!hub.runs_hidden());
        // Its stop report doesn't turn that into "stopped", and coming back doesn't restart.
        w.service_stopped();
        assert_eq!(w.on_screen(), Action::Nothing);
        assert_eq!(w.status().state, WatchState::NoNotifications);
        assert_eq!(
            seen.lock().unwrap().last(),
            Some(&WatchState::NoNotifications)
        );
        // Turning the setting off from there is plain off.
        assert_eq!(w.set_wanted(false), Action::Stop);
        assert_eq!(w.status().state, WatchState::Off);
    }

    #[test]
    fn a3_02_a_service_starting_after_notifications_went_off_is_stopped() {
        let (w, _, _) = watch();
        w.set_wanted(true);
        w.set_notifications(Notifications::Denied);
        assert_eq!(w.service_started(), Action::Stop);
        assert_eq!(w.status().state, WatchState::NoNotifications);
    }

    #[test]
    fn a3_02_a_permission_change_alone_is_still_reported() {
        let hub = Arc::new(PollerHub::new(Arc::new(|_| {})));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let rec = seen.clone();
        let w = AlertWatch::new(
            hub,
            Notifications::NotAsked,
            Arc::new(move |s| rec.lock().unwrap().push(s)),
        );
        assert_eq!(w.set_notifications(Notifications::Denied), Action::Nothing);
        assert_eq!(w.set_notifications(Notifications::Denied), Action::Nothing);
        assert_eq!(
            *seen.lock().unwrap(),
            [AlertWatchStatus {
                state: WatchState::Off,
                notifications: Notifications::Denied
            }]
        );
    }

    #[test]
    fn status_serialises_as_ipc_md_says() {
        let v = serde_json::to_value(AlertWatchStatus {
            state: WatchState::NoNotifications,
            notifications: Notifications::NotAsked,
        })
        .unwrap();
        assert_eq!(
            v,
            serde_json::json!({ "state": "no_notifications", "notifications": "not_asked" })
        );
        // The Kotlin plugin answers in the same words.
        let a: Notifications = serde_json::from_value(serde_json::json!("denied")).unwrap();
        assert_eq!(a, Notifications::Denied);
    }
}
