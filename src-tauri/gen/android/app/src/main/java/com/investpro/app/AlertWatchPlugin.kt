package com.investpro.app

import android.app.Activity
import android.content.Intent
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

// Starts and stops the alert-watch service for Rust (alert_watch.rs, ANDROID_PLAN A3-01).
// Only Rust calls it: no capability grants a webview this plugin. Android refuses to start a
// foreground service from the background; that error goes back to Rust, which then reports
// that alerts are not being watched.
@TauriPlugin
class AlertWatchPlugin(private val activity: Activity) : Plugin(activity) {
  private fun intent() = Intent(activity.applicationContext, AlertService::class.java)

  @Command
  fun start(invoke: Invoke) {
    AlertWatch.appStarted = true
    ContextCompat.startForegroundService(activity.applicationContext, intent())
    invoke.resolve()
  }

  @Command
  fun stop(invoke: Invoke) {
    activity.applicationContext.stopService(intent())
    invoke.resolve()
  }
}
