package com.investpro.app

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.os.IBinder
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
//
// A3-03: the service runs in its own process. The app binds to it while watching is on,
// so the service knows the app is there (and watches by itself once the app's process is
// gone); the service reports by broadcasts, received here and passed to Rust.
@TauriPlugin
class AlertWatchPlugin(private val activity: Activity) : Plugin(activity) {
  private val context: Context = activity.applicationContext
  private var bound = false

  private fun intent() = Intent(context, AlertService::class.java)

  private val connection = object : ServiceConnection {
    // The service has stopped the closed-app watcher before answering.
    override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
      AlertWatch.tookOver()
    }

    // Its process ended (Android stopped it).
    override fun onServiceDisconnected(name: ComponentName?) {
      AlertWatch.serviceStopped()
    }
  }

  private val reports = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      when (intent?.action) {
        AlertService.ACTION_STARTED -> AlertWatch.serviceStarted()
        AlertService.ACTION_STOPPED -> AlertWatch.serviceStopped()
        AlertService.ACTION_STOP_TAPPED -> AlertWatch.stopTapped()
      }
    }
  }

  init {
    val filter = IntentFilter().apply {
      addAction(AlertService.ACTION_STARTED)
      addAction(AlertService.ACTION_STOPPED)
      addAction(AlertService.ACTION_STOP_TAPPED)
    }
    // Only this app (its `:watch` process) can send these.
    ContextCompat.registerReceiver(context, reports, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
  }

  @Command
  fun start(invoke: Invoke) {
    ContextCompat.startForegroundService(context, intent())
    if (!bound) {
      // Flags 0: binding never keeps the service alive by itself (Stop must stop it).
      bound = context.bindService(intent(), connection, 0)
    }
    invoke.resolve()
  }

  @Command
  fun stop(invoke: Invoke) {
    context.stopService(intent())
    if (bound) {
      context.unbindService(connection)
      bound = false
    }
    invoke.resolve()
  }

  // "Stop" was tapped while the app wasn't running: true once, then cleared.
  @Command
  fun takeStopTapped(invoke: Invoke) {
    val prefs = context.getSharedPreferences(AlertService.STOP_PREFS, Context.MODE_PRIVATE)
    val tapped = prefs.getBoolean(AlertService.STOP_TAPPED, false)
    if (tapped) prefs.edit().remove(AlertService.STOP_TAPPED).commit()
    invoke.resolve(JSObject().put("tapped", tapped))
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
