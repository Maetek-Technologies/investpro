# Releasing InvestPro

Releases are built by `.github/workflows/release.yml` when a `v*` tag is pushed (or by
hand from the Actions tab). It builds the **prod** profile (`--features prod`:
`api.clearstreet.com`, `api.anthropic.com`, and—on desktop only—single instance and
updater; those desktop-only crates are omitted on Android) for:

- macOS Apple Silicon (`aarch64-apple-darwin`): `.dmg` and `.app.tar.gz` (+ `.sig`)
- Windows x64: NSIS `-setup.exe` and `.msi` (+ `.sig`)
- Android (arm64): `InvestPro_X.Y.Z_android-arm64.apk`, signed with the release keystore
  (added to the same draft after the desktop builds)

and uploads them with `latest.json` to a **draft** GitHub release named
"InvestPro vX.Y.Z". Nothing is published until you publish the draft. The in-app updater
(Settings → Updates) reads
`https://github.com/Maetek-Technologies/investpro/releases/latest/download/latest.json`, which only
points at **published** releases.

The proprietary `docs/clearstreet-openapi.yaml` is not needed to build (it is gitignored;
`pnpm install` skips type generation without it, as in CI).

## One-time setup: the updater signing key

For Maetek Technologies releases, this repo's updater public key (in
`src-tauri/tauri.conf.json`) and signing secrets are already configured. Keep the steps
below for key rotation or forks.

Update packages are signed with a Tauri updater key; the app refuses any package whose
signature doesn't match the public key built into it. This is separate from OS code
signing (not done yet, see below).

1. Generate the keypair (choose a password; keep both files out of the repo):

   ```sh
   pnpm tauri signer generate -w ~/.tauri/investpro.key
   ```

   This writes `~/.tauri/investpro.key` (private) and `~/.tauri/investpro.key.pub`
   (public). Back up the private key and its password somewhere safe: if you lose them,
   installed copies can never be updated again (users would have to reinstall by hand).

2. Store the private key and password as repo secrets (GitHub CLI, from the repo folder):

   ```sh
   gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/investpro.key
   gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
   ```

   (The second command prompts for the password, so it doesn't land in your shell
   history.)

3. Put the public key in `src-tauri/tauri.conf.json`, replacing the placeholder (or old
   key when rotating):

   ```json
   "plugins": {
     "updater": {
       "pubkey": "<the whole contents of ~/.tauri/investpro.key.pub>",
       ...
   ```

   Commit that change. The release workflow fails while the placeholder
   `REPLACE_WITH_UPDATER_PUBKEY` is still there, and a prod build with the placeholder
   says "Updates aren't set up in this build."

## One-time setup: the Android release keystore

For Maetek Technologies releases, the Android signing secrets (`ANDROID_KEY_BASE64`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) are already configured. Keep the steps below
for rotation or forks.

Android installs only signed APKs, and an installed copy only accepts an update signed
with the **same** key. Lose the keystore (or its password) and every Android user must
uninstall InvestPro, losing its data, before installing a newer version. Only you create
and hold it; it is never committed (`*.jks` and `keystore.properties` are gitignored).

1. Create it (Java's `keytool`; the JDK from the Android setup has it). Choose a strong
   password; `keytool` asks for it, so it stays out of your shell history:

   ```sh
   keytool -genkeypair -v -keystore ~/investpro-release.jks -storetype JKS \
     -keyalg RSA -keysize 4096 -validity 10000 -alias investpro
   ```

   Answer the name questions as you like (they show in the certificate, e.g. "Maetek
   Technologies"). Use the same password for the key when asked (the build expects one
   password for both).

2. Back up `~/investpro-release.jks` and the password somewhere safe and separate (a
   password manager with the file attached works). There is no way to recover them.

3. Store them as repo secrets (from the repo folder):

   ```sh
   base64 < ~/investpro-release.jks | tr -d '\n' | gh secret set ANDROID_KEY_BASE64
   gh secret set ANDROID_KEY_ALIAS --body investpro
   gh secret set ANDROID_KEY_PASSWORD
   ```

   (The last command prompts for the password.)

4. Optional, to build a signed APK locally: install the pinned toolchain matching CI
   (Node 24, pnpm 12, Java 21, Android SDK `platforms;android-37.0` and
   `build-tools;37.0.0`, NDK `30.0.16248370` with `NDK_HOME` set, and Rust target
   `aarch64-linux-android`), then create `src-tauri/gen/android/keystore.properties`
   (gitignored) with

   ```
   keyAlias=investpro
   password=<the password>
   storeFile=/Users/<you>/investpro-release.jks
   ```

   then `pnpm tauri android build --apk --target aarch64 --features prod`. Without that
   file the release APK is built unsigned (and can't be installed).

While any of the three secrets is missing, the workflow's Android job fails at its first
step; the desktop builds are already in the draft, and only the APK is missing.

5. Check the secrets without making a release: Actions → Release → Run workflow, tick
   "Android signing check only" (or
   `gh workflow run release.yml --ref <branch> -f android_signing_check=true`). It runs
   `check-version` and the Android job (skipping the desktop jobs): it builds and signs
   the APK, and `apksigner` prints the certificate. It uploads nothing and creates or
   changes no release. Compare the printed SHA-256 with
   `keytool -list -v -keystore ~/investpro-release.jks -alias investpro`.

## Each release

1. Bump the version in **all three** files to the same value (the workflow checks):
   `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (then run
   `cargo check` in `src-tauri` so `Cargo.lock` updates).
2. Add a section to `CHANGELOG.md`. If user-facing features, platforms, or install
   instructions changed, also check and update `USER_GUIDE.md`, `site/guide.html`, and
   `site/index.html` (pushing `site/` to `main` deploys via
   `.github/workflows/pages.yml`).
3. Commit, make sure CI is green, then tag and push the tag (e.g. `v0.3.1`):

   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

   The tag must be `v` + the version, or the workflow stops.
4. Wait for the "Release" workflow (all jobs). Open the draft release on GitHub and
   check it has, for each desktop platform, the installer(s), the updater package and its
   `.sig`, plus `latest.json` (with `darwin-aarch64` and `windows-x86_64` entries pointing
   at this tag), and `InvestPro_X.Y.Z_android-arm64.apk`.
5. Install the draft's builds on a Mac, a Windows PC, and an Android phone or emulator
   (`InvestPro_X.Y.Z_android-arm64.apk`). They are prod builds (they talk to
   `api.clearstreet.com`, not the mock), so only check that the app starts, shows the
   right version in Settings → Updates, and connects. Place no orders for this check.
6. Edit the release notes if you like, then **Publish release**. From then on, older
   installs see the update the next time they start (one quiet check at launch shows
   "Update available" in the status bar, P8-04) or when the user presses "Check for
   updates". On desktop, installing downloads and applies the signed updater package; on
   Android, the update check is notice-only and opens the GitHub Releases page so the
   user can download and install the new APK by hand.

The app never installs by itself. Its only automatic step is that one quiet check at
launch (errors and offline are ignored). On desktop, installing asks in a native dialog,
turns live trading off, waits until no order change is being sent, then restarts.

## Unsigned builds (no OS code signing yet)

Task P7-02 (Apple notarisation, Windows Authenticode) is deferred, so the OS warns on
first launch:

- **macOS** (Gatekeeper): "InvestPro can't be opened because Apple cannot check it for
  malicious software" (or "is damaged"). Open it anyway: in Finder, Control-click
  InvestPro.app → **Open** → **Open**; or System Settings → Privacy & Security → "InvestPro
  was blocked…" → **Open Anyway**. If macOS says the app "is damaged", remove the download
  quarantine flag: `xattr -dr com.apple.quarantine /Applications/InvestPro.app`.
  Updates installed by the app itself don't need this again.
- **Windows** (SmartScreen): "Windows protected your PC". Click **More info** → **Run
  anyway**. The installer may also show "Unknown publisher".

- **Android**: the APK isn't from Google Play, so Android asks to allow installs from the
  app that opened it (the browser or Files): **Settings** → allow from this source → back
  → **Install**. Play Protect may say it doesn't recognise the app: **More details** →
  **Install anyway**. Later versions install over it (same key) and keep its data.
  If Android says only "App not installed", a copy signed with another key (a debug
  build) is still on the phone, maybe in the Private space or the work profile: Android
  allows one key per app across all of them. Uninstall that copy (it loses its data),
  then install again.

Only install builds you downloaded from this repo's Releases page.
