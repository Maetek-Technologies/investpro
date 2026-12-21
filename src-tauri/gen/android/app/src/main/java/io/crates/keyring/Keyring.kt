package io.crates.keyring

import android.content.Context

// Name fixed by the `android-native-keyring-store` crate (its exported JNI function). The
// `:watch` process has no Tauri screen to set up the Android context the saved key needs;
// AlertService calls this first. Calling it again does nothing.
class Keyring {
  companion object {
    external fun initializeNdkContext(context: Context)
  }
}
