package com.investpro.app

// Tells Rust which screens are visible (src-tauri/src/screens.rs), so that leaving the app
// turns live trading off and opening the chart doesn't. Every activity must report all three.
// The native library is loaded by the generated `Rust` object before any screen starts.
object Screens {
  @JvmStatic external fun started(screen: Int)
  @JvmStatic external fun stopped(screen: Int)
  // `expected`: the screen is moving to another of ours (AppActivity.onPause).
  @JvmStatic external fun paused(screen: Int, expected: Boolean)
}
