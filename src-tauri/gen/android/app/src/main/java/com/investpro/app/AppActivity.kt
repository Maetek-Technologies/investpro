package com.investpro.app

import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.inspector.WindowInspector
import androidx.lifecycle.Lifecycle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

// Every InvestPro screen extends this: it reports the screen to Rust (Screens.kt) and keeps
// the page clear of the status bar, the gesture bar, a camera cutout and the keyboard.
abstract class AppActivity : TauriActivity() {
  // When this screen last started one of ours (the chart). Its pause is then expected.
  private var openedOwnScreenAt = 0L

  override fun onCreate(savedInstanceState: Bundle?) {
    // The app switcher would otherwise show the snapshot taken as the app left, which can
    // still read LIVE ON after Rust turned it off (SAFETY S-3). Android 13 and later.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
    }
    enableEdgeToEdge(
      SystemBarStyle.dark(Color.TRANSPARENT),
      SystemBarStyle.dark(Color.TRANSPARENT),
    )
    super.onCreate(savedInstanceState)
    ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(android.R.id.content)) { view, insets ->
      val edges = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime(),
      )
      view.setPadding(edges.left, edges.top, edges.right, edges.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onStart() {
    super.onStart()
    Screens.started(id)
  }

  // Tauri opens the chart through here (WryActivity.startActivity → startActivity(Intent)).
  override fun startActivity(intent: Intent, options: Bundle?) {
    if (intent.component?.packageName == packageName) {
      openedOwnScreenAt = SystemClock.elapsedRealtime()
    }
    super.startActivity(intent, options)
  }

  // Leaving the top spot is expected only when we are moving to another of our screens: we
  // just opened one, or we are closing on top of one (Back from the chart). Anything else,
  // such as the app switcher, split screen or a system prompt, turns live trading off
  // (SAFETY S-3). The app switcher doesn't even pause the app, so the top-spot change is
  // reported as well (Android 10 and later); either one is enough.
  private fun movingToOwnScreen(): Boolean =
    SystemClock.elapsedRealtime() - openedOwnScreenAt < OPEN_GRACE_MS ||
      (isFinishing && !isTaskRoot)

  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    if (!isTopResumedActivity) {
      Screens.paused(id, movingToOwnScreen())
    }
  }

  override fun onPause() {
    val expected = movingToOwnScreen()
    super.onPause()
    Screens.paused(id, expected)
  }

  // The app switcher (Android 10 and later) and the notification shade don't pause the app
  // at all; the screen only loses focus. Focus moving to another window of ours (a confirm
  // dialog, a select or date picker, the chart) is fine; anywhere else turns live trading
  // off. While one of our windows has it we keep checking, because the switcher can open on
  // top of a dialog too. Android 9 and older pause the app for the switcher (onPause above).
  // When one of our windows closes, focus is briefly nowhere before it comes back, so it
  // counts as gone only after FOCUS_MISSES checks in a row.
  private var focusMisses = 0

  private val focusCheck = object : Runnable {
    override fun run() {
      if (hasWindowFocus() || !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
        return
      }
      focusMisses = if (focusIsInApp()) 0 else focusMisses + 1
      if (focusMisses < FOCUS_MISSES) {
        window.decorView.postDelayed(this, FOCUS_CHECK_MS)
      } else {
        Screens.paused(id, false)
      }
    }
  }

  private fun focusIsInApp(): Boolean =
    WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    val decor = window.decorView
    decor.removeCallbacks(focusCheck)
    focusMisses = 0
    if (!hasFocus && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      // The window that takes focus gets it a moment later.
      decor.postDelayed(focusCheck, FOCUS_CHECK_MS)
    }
  }

  override fun onResume() {
    super.onResume()
    openedOwnScreenAt = 0L
  }

  override fun onStop() {
    super.onStop()
    Screens.stopped(id)
  }

  private companion object {
    // Opening the chart pauses this screen within a few frames; a failed launch must not
    // excuse a later pause.
    const val OPEN_GRACE_MS = 2000L
    // How often to check where focus went. A window of ours that takes longer than
    // FOCUS_MISSES checks to get focus counts as leaving: live trading goes off, the safe side.
    const val FOCUS_CHECK_MS = 250L
    const val FOCUS_MISSES = 2
  }
}
