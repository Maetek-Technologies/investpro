package com.investpro.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

// Starts and stops the alert-watch service for Rust (alert_watch.rs, ANDROID_PLAN A3-01).
// Only Rust calls it: no capability grants a webview this plugin. Android refuses to start a
// foreground service from the background; that error goes back to Rust, which then reports
// that alerts are not being watched. `openNotificationSettings` (A3-02) opens InvestPro's
// page in Android's notification settings, where a refused permission is turned back on.
// `notifications` says whether InvestPro may post them: Android's own answer, plus whether
// Rust ever asked (`markAsked`, kept here), since Android doesn't tell "never asked" from
// "turned off in settings".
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

  private fun prefs() =
    activity.applicationContext.getSharedPreferences("alert_watch", Context.MODE_PRIVATE)

  @Command
  fun notifications(invoke: Invoke) {
    val state = when {
      NotificationManagerCompat.from(activity).areNotificationsEnabled() -> "allowed"
      prefs().getBoolean("asked", false) -> "denied"
      else -> "not_asked"
    }
    invoke.resolve(JSObject().put("notifications", state))
  }

  @Command
  fun markAsked(invoke: Invoke) {
    prefs().edit().putBoolean("asked", true).apply()
    invoke.resolve()
  }

  @Command
  fun openNotificationSettings(invoke: Invoke) {
    val settings = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
      .putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
    activity.startActivity(settings)
    invoke.resolve()
  }
}
