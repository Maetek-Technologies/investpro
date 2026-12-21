//! Fingerprint or PIN before live trading goes on (Android, ANDROID_PLAN D-A7 / A0-08,
//! SAFETY.md S-3). Checked from Rust after the native "Turn on live trading?" dialog, so the
//! webview can't skip it. Anything but a success leaves live trading off.

pub const CHECK_TITLE: &str = "Turn on live trading";
pub const CHECK_REASON: &str = "Confirm it's you to turn on live trading.";
/// `blocked` message when the phone has no screen lock to check against.
pub const NO_SCREEN_LOCK_MESSAGE: &str = "Set a screen lock (PIN, pattern, password or fingerprint) on this phone to turn on live trading. Live trading is still off.";

/// What the check returned.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckResult {
    Passed,
    /// Failed, cancelled, timed out, locked out or any error.
    NotPassed,
    /// The phone has no screen lock, so there is nothing to check against.
    NoScreenLock,
}

pub trait UserCheck: Send + Sync {
    /// Shows the system prompt and blocks until it closes. Call from a blocking thread
    /// (`spawn_blocking`), never the async runtime.
    fn verify(&self) -> CheckResult;
}

/// Desktop: there is no check (D-A7 is for the phone).
pub struct NoCheck;

impl UserCheck for NoCheck {
    fn verify(&self) -> CheckResult {
        CheckResult::Passed
    }
}

#[cfg(target_os = "android")]
pub use android::BiometricCheck;

#[cfg(target_os = "android")]
mod android {
    use tauri::{AppHandle, Wry};
    use tauri_plugin_biometric::{AuthOptions, BiometricExt as _, Error};

    use super::{CHECK_REASON, CHECK_TITLE, CheckResult, UserCheck};

    /// `tauri-plugin-biometric` (user-approved 2026-12-20): `BiometricPrompt` with the
    /// device credential allowed, so a PIN, pattern or password works too.
    pub struct BiometricCheck(pub AppHandle<Wry>);

    impl UserCheck for BiometricCheck {
        fn verify(&self) -> CheckResult {
            let options = AuthOptions {
                allow_device_credential: true,
                title: Some(CHECK_TITLE.to_string()),
                ..AuthOptions::default()
            };
            match self
                .0
                .biometric()
                .authenticate(CHECK_REASON.to_string(), options)
            {
                Ok(()) => CheckResult::Passed,
                Err(e) => {
                    let code = error_code(&e);
                    tracing::info!(
                        code = code.unwrap_or("none"),
                        "fingerprint or PIN not confirmed"
                    );
                    if code == Some("passcodeNotSet") {
                        CheckResult::NoScreenLock
                    } else {
                        CheckResult::NotPassed
                    }
                }
            }
        }
    }

    /// The plugin's Android error code (`userCancel`, `passcodeNotSet`, …), if any.
    fn error_code(e: &Error) -> Option<&str> {
        match e {
            Error::PluginInvoke(tauri::plugin::mobile::PluginInvokeError::InvokeRejected(r)) => {
                r.code.as_deref()
            }
            _ => None,
        }
    }
}

#[cfg(test)]
pub mod fake {
    use std::collections::VecDeque;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::{CheckResult, UserCheck};

    /// Returns the scripted results in order, then `NotPassed`; counts the prompts.
    pub struct FakeCheck {
        results: Mutex<VecDeque<CheckResult>>,
        calls: AtomicUsize,
        /// Runs while the "prompt" is open (to simulate the app being left meanwhile).
        during: Mutex<Option<Box<dyn FnOnce() + Send>>>,
    }

    impl FakeCheck {
        pub fn results(results: impl IntoIterator<Item = CheckResult>) -> Self {
            Self {
                results: Mutex::new(results.into_iter().collect()),
                calls: AtomicUsize::new(0),
                during: Mutex::new(None),
            }
        }

        pub fn during(self, f: impl FnOnce() + Send + 'static) -> Self {
            *self.during.lock().unwrap() = Some(Box::new(f));
            self
        }

        pub fn calls(&self) -> usize {
            self.calls.load(Ordering::SeqCst)
        }
    }

    impl UserCheck for FakeCheck {
        fn verify(&self) -> CheckResult {
            self.calls.fetch_add(1, Ordering::SeqCst);
            if let Some(f) = self.during.lock().unwrap().take() {
                f();
            }
            self.results
                .lock()
                .unwrap()
                .pop_front()
                .unwrap_or(CheckResult::NotPassed)
        }
    }
}
