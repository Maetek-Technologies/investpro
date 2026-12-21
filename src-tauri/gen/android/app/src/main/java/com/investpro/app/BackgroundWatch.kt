package com.investpro.app

import android.content.Context
import io.crates.keyring.Keyring

// The alerts-only watcher in the `:watch` process (src-tauri/src/background_watch.rs).
// AlertService runs it while the app's process is gone. The app's own process never calls
// these.
object BackgroundWatch {
  init {
    System.loadLibrary("investpro_lib")
  }

  // Sets up the Android context the saved key needs (this process has no Tauri screen to
  // do it). Loads the library first (this object's init). Calling it again does nothing.
  @JvmStatic fun prepare(context: Context) {
    Keyring.initializeNdkContext(context)
  }

  // True when watching started (false: no saved key, or the database couldn't be opened).
  @JvmStatic external fun start(dataDir: String): Boolean
  @JvmStatic external fun stop()
  // Blocks until there is something to post ("title\nbody"); null once watching ended.
  @JvmStatic external fun nextNote(): String?
}
