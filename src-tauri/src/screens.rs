//! Which of the app's Android screens (activities) are visible (SAFETY.md S-3).
//!
//! The app has two: the main screen and the chart. Leaving the app turns live trading off;
//! moving between the two doesn't. Android starts the next screen before it stops the last
//! one, so the app was left exactly when a stop leaves **no** screen started. This holds for
//! main → chart, Back, Home, an app switch and the screen lock, from either screen.
//!
//! Tauri forwards only `onPause`/`onResume`, which can't tell opening the chart from going
//! Home, so the activities report `onStart`/`onStop` here themselves (gen/android
//! `Screens.kt`).

use std::collections::BTreeSet;

use crate::pollers::PollerHub;
use crate::pollers::quotes::{QuoteSubscriptions, set_window_hidden};
use crate::safety::live::LiveTrading;

/// What a screen starting or stopping means for the app.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Change {
    /// The first screen became visible.
    Entered,
    /// No screen is visible any more.
    Left,
    /// The app was visible before and still is.
    StillVisible,
}

/// The ids of the started screens.
#[derive(Debug, Default)]
pub struct Screens {
    started: BTreeSet<i32>,
}

impl Screens {
    pub const fn new() -> Self {
        Self {
            started: BTreeSet::new(),
        }
    }

    pub fn started(&mut self, screen: i32) -> Change {
        let first = self.started.is_empty();
        self.started.insert(screen);
        if first {
            Change::Entered
        } else {
            Change::StillVisible
        }
    }

    /// A stop we saw no start for also counts as leaving when nothing else is visible: if in
    /// doubt, live trading goes off.
    pub fn stopped(&mut self, screen: i32) -> Change {
        self.started.remove(&screen);
        if self.started.is_empty() {
            Change::Left
        } else {
            Change::StillVisible
        }
    }

    pub fn any_visible(&self) -> bool {
        !self.started.is_empty()
    }
}

/// Coming back never turns live trading on again.
pub fn apply(change: Change, live: &LiveTrading, quotes: &QuoteSubscriptions, pollers: &PollerHub) {
    match change {
        Change::Left => {
            live.force_off("app left the screen");
            set_window_hidden(quotes, pollers, true);
        }
        Change::Entered => set_window_hidden(quotes, pollers, false),
        Change::StillVisible => {}
    }
}

#[cfg(target_os = "android")]
pub use android::attach;

#[cfg(target_os = "android")]
mod android {
    use std::ffi::c_void;
    use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};

    use tauri::{AppHandle, Manager as _};

    use super::{Change, Screens, apply};
    use crate::state::AppState;

    static SCREENS: Mutex<Screens> = Mutex::new(Screens::new());
    static APP: OnceLock<AppHandle> = OnceLock::new();

    fn screens() -> MutexGuard<'static, Screens> {
        // A poisoned set is still a whole set.
        SCREENS.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Call once [`AppState`] is managed. Before that live trading can't be on.
    pub fn attach(app: AppHandle) {
        let _ = APP.set(app);
        // The user may have left while the app was still starting.
        if !screens().any_visible() {
            notify(Change::Left);
        }
    }

    fn notify(change: Change) {
        if let Some(state) = APP.get().and_then(|app| app.try_state::<AppState>()) {
            apply(change, &state.live, &state.quotes, &state.pollers);
        }
    }

    // The names are fixed by JNI: package, class and method of `Screens.kt`.
    // SAFETY (`no_mangle`): no other function has these names. The two pointers are JNI's
    // environment and class; they are never used.
    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_Screens_started(
        _env: *mut c_void,
        _class: *mut c_void,
        screen: i32,
    ) {
        let change = screens().started(screen);
        notify(change);
    }

    #[unsafe(no_mangle)]
    extern "system" fn Java_com_investpro_app_Screens_stopped(
        _env: *mut c_void,
        _class: *mut c_void,
        screen: i32,
    ) {
        let change = screens().stopped(screen);
        notify(change);
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::safety::live::test_support::{Recorder, live, turn_on};

    const MAIN: i32 = 1;
    const CHART: i32 = 2;

    struct Phone {
        screens: Screens,
        live: Arc<LiveTrading>,
        rec: Arc<Recorder>,
        quotes: QuoteSubscriptions,
        hub: PollerHub,
    }

    impl Phone {
        /// The app open on the main screen with live trading on.
        async fn live_on_main() -> Self {
            let (live, rec) = live();
            let mut phone = Self {
                screens: Screens::new(),
                live,
                rec,
                quotes: QuoteSubscriptions::new(),
                hub: PollerHub::new(Arc::new(|_| {})),
            };
            phone.start(MAIN);
            turn_on(&phone.live).await;
            phone
        }

        fn start(&mut self, screen: i32) {
            let change = self.screens.started(screen);
            apply(change, &self.live, &self.quotes, &self.hub);
        }

        fn stop(&mut self, screen: i32) {
            let change = self.screens.stopped(screen);
            apply(change, &self.live, &self.quotes, &self.hub);
        }

        fn open_chart(&mut self) {
            self.start(CHART);
            self.stop(MAIN);
        }

        fn assert_on(&self) {
            assert!(self.live.is_on());
            assert!(!self.quotes.is_alerts_only(), "quotes keep coming");
        }

        fn assert_off(&self) {
            assert!(!self.live.is_on());
            assert_eq!(self.rec.emitted().last(), Some(&false), "UI told it is off");
            assert!(self.quotes.is_alerts_only());
        }
    }

    #[tokio::test]
    async fn s3_opening_the_chart_and_going_back_keeps_live_on() {
        let mut phone = Phone::live_on_main().await;
        phone.open_chart();
        phone.assert_on();
        phone.start(MAIN);
        phone.stop(CHART);
        phone.assert_on();
        assert_eq!(phone.rec.emitted(), [true], "never went off in between");
    }

    /// Home, an app switch and the screen lock all stop the visible screen.
    #[tokio::test]
    async fn s3_leaving_the_app_from_the_main_screen_turns_live_off() {
        let mut phone = Phone::live_on_main().await;
        phone.stop(MAIN);
        phone.assert_off();
        phone.start(MAIN);
        assert!(!phone.live.is_on(), "coming back doesn't turn it on");
        assert!(!phone.quotes.is_alerts_only(), "quotes come back");
    }

    #[tokio::test]
    async fn s3_leaving_the_app_from_the_chart_turns_live_off() {
        let mut phone = Phone::live_on_main().await;
        phone.open_chart();
        phone.stop(CHART);
        phone.assert_off();
        phone.start(CHART);
        assert!(!phone.live.is_on(), "coming back doesn't turn it on");
    }

    #[tokio::test]
    async fn s3_leaving_after_a_visit_to_the_chart_turns_live_off() {
        let mut phone = Phone::live_on_main().await;
        phone.open_chart();
        phone.start(MAIN);
        phone.stop(CHART);
        phone.stop(MAIN);
        phone.assert_off();
    }

    #[tokio::test]
    async fn s3_a_stop_without_a_start_turns_live_off() {
        let (live, _) = live();
        turn_on(&live).await;
        let change = Screens::new().stopped(MAIN);
        let hub = PollerHub::new(Arc::new(|_| {}));
        apply(change, &live, &QuoteSubscriptions::new(), &hub);
        assert!(!live.is_on());
    }

    /// A screen that doesn't report would break the rule above without any error.
    #[test]
    fn s3_every_android_screen_reports_start_and_stop() {
        macro_rules! android {
            ($path:literal) => {
                include_str!(concat!("../gen/android/app/src/main/", $path))
            };
        }
        let manifest = android!("AndroidManifest.xml");
        assert_eq!(manifest.matches("<activity").count(), 2);
        for (name, source) in [
            (
                "MainActivity",
                android!("java/com/investpro/app/MainActivity.kt"),
            ),
            (
                "ChartActivity",
                android!("java/com/investpro/app/ChartActivity.kt"),
            ),
        ] {
            assert!(manifest.contains(&format!("android:name=\".{name}\"")));
            assert!(source.contains(&format!("class {name} : AppActivity()")));
        }
        // A Windows checkout has CRLF line ends.
        let base = android!("java/com/investpro/app/AppActivity.kt").replace("\r\n", "\n");
        assert!(base.contains("super.onStart()\n    Screens.started(id)"));
        assert!(base.contains("super.onStop()\n    Screens.stopped(id)"));
        let kotlin = android!("java/com/investpro/app/Screens.kt");
        assert!(kotlin.contains("package com.investpro.app"));
        assert!(kotlin.contains("object Screens"));
        for method in ["started", "stopped"] {
            assert!(kotlin.contains(&format!("@JvmStatic external fun {method}(screen: Int)")));
        }
    }
}
