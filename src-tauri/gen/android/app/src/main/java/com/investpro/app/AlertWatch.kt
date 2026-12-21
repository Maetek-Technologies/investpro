package com.investpro.app

// Tells Rust about the alert-watch service (src-tauri/src/alert_watch.rs). The native library
// is loaded by the generated `Rust` object, before any screen starts the service.
object AlertWatch {
  // True once the app (Rust) asked for the service in this process. Android can restart the
  // service on its own in a new process without the app; it must then stop at once, never
  // call into Rust, and never show "Watching" when nothing is checking prices.
  @Volatile var appStarted = false

  @JvmStatic external fun serviceStarted()
  @JvmStatic external fun serviceStopped()
  // "Stop" in the notification: watching goes off and the setting is saved as off.
  @JvmStatic external fun stopTapped()
}
