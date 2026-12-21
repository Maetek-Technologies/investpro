package com.investpro.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

// Keeps InvestPro running while it is off screen so price alerts are still checked
// (ANDROID_PLAN A3-01, src-tauri/src/alert_watch.rs). Android shows its notification for as
// long as it runs; "Stop" in it turns watching off. It holds a partial wake lock: with the
// screen off the phone would otherwise sleep and no prices would be checked.
//
// It never trades: the Rust side polls only quotes for alerts while no screen is visible, and
// live trading is off whenever the app is left (screens.rs).
class AlertService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var reported = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Restarted by Android without the app: nothing would check prices. Stop, silently.
    if (!AlertWatch.appStarted) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (intent?.action == ACTION_STOP) {
      AlertWatch.stopTapped()
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      ServiceCompat.startForeground(
        this,
        NOTIFICATION_ID,
        notification(),
        if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
      )
    } catch (e: Exception) {
      // Refused (started from the background, or not allowed): onDestroy reports it to Rust.
      stopSelf()
      return START_NOT_STICKY
    }
    if (wakeLock == null) {
      val power = getSystemService(POWER_SERVICE) as PowerManager
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "InvestPro:alerts").apply {
        setReferenceCounted(false)
        acquire()
      }
    }
    if (!reported) {
      reported = true
      AlertWatch.serviceStarted()
    }
    // Not restarted after Android kills the app: nothing would be checking prices then. Rust
    // reports "not watching" and the app starts it again when it is next opened.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    wakeLock?.release()
    wakeLock = null
    if (AlertWatch.appStarted) {
      AlertWatch.serviceStopped()
    }
    super.onDestroy()
  }

  private fun notification(): Notification {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW)
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    val open = PendingIntent.getActivity(
      this,
      0,
      Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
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
      .setContentIntent(open)
      .addAction(0, STOP_LABEL, stop)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .build()
  }

  companion object {
    const val ACTION_STOP = "com.investpro.app.STOP_WATCHING_ALERTS"
    const val CHANNEL_ID = "alert_watch"
    const val NOTIFICATION_ID = 7301
    // UI_SPEC §4.1 "Background alerts".
    const val CHANNEL_NAME = "Watching price alerts"
    const val TITLE = "Watching your price alerts"
    const val TEXT = "InvestPro checks prices for your alerts while it's in the background. Live trading is off until you're back."
    const val STOP_LABEL = "Stop"
  }
}
