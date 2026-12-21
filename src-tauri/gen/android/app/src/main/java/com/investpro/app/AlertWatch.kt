package com.investpro.app

// Tells Rust in the app's process about the alert-watch service
// (src-tauri/src/alert_watch.rs). Called only from AlertWatchPlugin, in the app's process;
// the service runs in its own process and reports by broadcast.
object AlertWatch {
  @JvmStatic external fun serviceStarted()
  @JvmStatic external fun serviceStopped()
  // "Stop" in the notification: watching goes off and the setting is saved as off.
  @JvmStatic external fun stopTapped()
  // The app is bound: the closed-app watcher has stopped; read the alert rules again.
  @JvmStatic external fun tookOver()
}
