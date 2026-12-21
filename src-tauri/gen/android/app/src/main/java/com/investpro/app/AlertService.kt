package com.investpro.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import java.util.concurrent.atomic.AtomicInteger

// Watches price alerts while InvestPro is off screen or closed (ANDROID_PLAN A3-01, A3-03;
// src-tauri/src/alert_watch.rs, background_watch.rs). Android shows its notification for as
// long as it runs; "Stop" in it turns watching off. It holds a partial wake lock: with the
// screen off the phone would otherwise sleep and no prices would be checked.
//
// It runs in its own process (`:watch`), so it outlives the app's process, which ends when
// InvestPro is closed. While the app is bound to it, the app checks prices and this only
// holds the notification. When the app's process goes away (its binding with it), this
// starts the alerts-only watcher in this process; when the app binds again, that stops
// first. Neither ever trades: the watcher has no session and refuses every order request.
//
// It tells the app what happens by broadcasts to the app's own package (the app's plugin
// listens, AlertWatchPlugin.kt).
class AlertService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var foreground = false
  private var destroyed = false
  @Volatile private var appBound = false
  @Volatile private var watching = false
  private val main = Handler(Looper.getMainLooper())
  private val binder = Binder()

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      // The app saves the setting off: now if it runs, else when it next starts.
      if (appBound) {
        tell(ACTION_STOP_TAPPED)
      } else {
        getSharedPreferences(STOP_PREFS, Context.MODE_PRIVATE).edit().putBoolean(STOP_TAPPED, true).commit()
      }
      stopSelf()
      return START_NOT_STICKY
    }
    if (!foreground) {
      try {
        ServiceCompat.startForeground(
          this,
          NOTIFICATION_ID,
          notification(),
          if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
        )
      } catch (e: Exception) {
        // Refused (started from the background, or not allowed): onDestroy reports it.
        stopSelf()
        return START_NOT_STICKY
      }
      foreground = true
      val power = getSystemService(POWER_SERVICE) as PowerManager
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "InvestPro:alerts").apply {
        setReferenceCounted(false)
        acquire()
      }
    }
    // Every start request (the app asks again each time it starts) is answered.
    tell(ACTION_STARTED)
    // Restarted by Android with the app gone: the watcher takes over.
    watchSoonIfAppGone()
    // Not restarted after Android kills this process; the app starts it again when opened.
    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder {
    appBound = true
    stopWatching()
    return binder
  }

  override fun onRebind(intent: Intent?) {
    appBound = true
    stopWatching()
  }

  // The app unbound: it stopped watching (then this service is being stopped too) or its
  // process ended (closed from the recent apps, Back on the first screen, or Android).
  override fun onUnbind(intent: Intent?): Boolean {
    appBound = false
    watchSoonIfAppGone()
    return true
  }

  override fun onDestroy() {
    destroyed = true
    stopWatching()
    wakeLock?.release()
    wakeLock = null
    tell(ACTION_STOPPED)
    super.onDestroy()
  }

  // After a short wait, so a stop that unbinds first doesn't start the watcher for nothing.
  private fun watchSoonIfAppGone() {
    main.postDelayed({
      if (!destroyed && foreground && !appBound) startWatching()
    }, TAKE_OVER_DELAY_MS)
  }

  private fun startWatching() {
    if (watching) return
    watching = true
    val dataDir = applicationInfo.dataDir
    Thread {
      BackgroundWatch.prepare(applicationContext)
      if (!BackgroundWatch.start(dataDir)) {
        watching = false
        main.post { if (!appBound) stopSelf() }
        return@Thread
      }
      while (true) {
        val note = BackgroundWatch.nextNote() ?: break
        show(note)
      }
      // Ended on its own (the key was refused): nothing checks prices any more.
      if (watching) {
        watching = false
        main.post { if (!appBound) stopSelf() }
      }
    }.start()
  }

  private fun stopWatching() {
    if (!watching) return
    watching = false
    BackgroundWatch.stop()
  }

  private fun tell(action: String) {
    sendBroadcast(Intent(action).setPackage(packageName))
  }

  private fun openApp(): PendingIntent = PendingIntent.getActivity(
    this,
    0,
    Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  )

  // "title\nbody" from the watcher: an alert fired, or watching paused.
  private fun show(note: String) {
    val title = note.substringBefore('\n')
    val body = note.substringAfter('\n', "")
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(
        NotificationChannel(ALERTS_CHANNEL_ID, ALERTS_CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH),
      )
    }
    val n = NotificationCompat.Builder(this, ALERTS_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_launcher_foreground)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(openApp())
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .build()
    try {
      NotificationManagerCompat.from(this).notify(NEXT_ID.incrementAndGet(), n)
    } catch (e: SecurityException) {
      // Notifications turned off meanwhile: the app says so when it is next opened.
    }
  }

  private fun notification(): Notification {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW)
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    val stop = PendingIntent.getService(
      this,
      1,
      Intent(this, AlertService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_launcher_foreground)
      .setContentTitle(TITLE)
      .setContentText(TEXT)
      .setStyle(NotificationCompat.BigTextStyle().bigText(TEXT))
      .setContentIntent(openApp())
      .addAction(0, STOP_LABEL, stop)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .build()
  }

  companion object {
    const val ACTION_STOP = "com.investpro.app.STOP_WATCHING_ALERTS"
    // Broadcasts to the app (AlertWatchPlugin.kt).
    const val ACTION_STARTED = "com.investpro.app.ALERT_WATCH_STARTED"
    const val ACTION_STOPPED = "com.investpro.app.ALERT_WATCH_STOPPED"
    const val ACTION_STOP_TAPPED = "com.investpro.app.ALERT_WATCH_STOP_TAPPED"
    // "Stop" tapped while the app wasn't running (its own file: two processes).
    const val STOP_PREFS = "alert_watch_stop"
    const val STOP_TAPPED = "stop_tapped"
    const val TAKE_OVER_DELAY_MS = 1000L
    const val CHANNEL_ID = "alert_watch"
    const val NOTIFICATION_ID = 7301
    const val ALERTS_CHANNEL_ID = "price_alerts"
    private val NEXT_ID = AtomicInteger(7400)
    // UI_SPEC §4.1 "Background alerts".
    const val CHANNEL_NAME = "Watching price alerts"
    const val ALERTS_CHANNEL_NAME = "Price alerts"
    const val TITLE = "Watching your price alerts"
    const val TEXT = "InvestPro checks prices for your alerts while it's in the background or closed. Live trading is off until you're back."
    const val STOP_LABEL = "Stop"
  }
}
