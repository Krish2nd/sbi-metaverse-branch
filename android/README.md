# Android APK — signed installable build

The web app (`src/`, the source of truth) wrapped in a thin native WebView
shell, per the route in [`../ANDROID_APK.md`](../ANDROID_APK.md) §6
("wrap first, don't rewrite"). The touch controls, HUD and graphics logic are
unchanged: the shell only serves the built web app (`dist/`) from a virtual
https origin inside the APK, so it runs **offline** after install.

## Signed id of this release

| Field | Value |
| --- | --- |
| Application ID | `in.krish2nd.sbimetaverse` |
| Version code | `76` (increase on every release) |
| Version name | `76.0` (mirrors the in-app "Version R76" stamp) |
| Min / target SDK | 26 (Android 8.0) / 35 (Android 15) |
| Signing alias | `sbimetaverse` |
| Signing certificate SHA-256 | printed by CI (`apksigner verify --print-certs`) and in the keystore note |

The applicationId and the signing keystore together are the update identity:
future APKs must keep both, or Android will refuse the upgrade and demand an
uninstall first.

## How it is built

CI (`.github/workflows/build-apk.yml`, *"Build signed Android APK"*) on every
run:

1. `npm ci && npm run build` — builds the web app.
2. `node tools/sync-android-assets.mjs` — copies `dist/` into
   `android/app/src/main/assets/www/` (generated; git-ignored).
3. `gradle -p android :app:assembleRelease` — builds and signs the release APK.
4. `apksigner verify --verbose --print-certs` — proves the signature.
5. The APK is uploaded as a workflow artifact named
   `SBI-Metaverse-Branch-R<versionCode>.apk`. On non-`main` branches it is
   also committed back to `releases/` on that branch, so it can be downloaded
   straight from the branch page.

To trigger a build outside CI: GitHub → Actions → *Build signed Android APK* →
Run workflow (choose the branch). Pushing to `main` or an `arena/**` branch
with web/android changes also builds it.

### Signing keystore custody

The private key never enters git. Two cases:

- **Repository secrets set** (`ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` in
  Settings → Secrets and variables → Actions): CI decodes and uses that
  keystore. This is the normal, stable setup.
- **Secrets absent**: CI generates a fresh release keystore for that run and
  uploads it with its passwords as the `signing-keystore-keep-safe` artifact.
  Download it, keep it backed up somewhere private, and add it as the secrets
  above (base64-encode the `.keystore` file) so later builds keep the same
  signed id. Losing this keystore means future APKs cannot upgrade-install
  over this one (users would reinstall).

### Local build (optional)

Needs JDK 17, Gradle 8.10+, and the Android SDK (platform 35, build-tools
35.0.0):

```sh
npm ci && npm run build && node tools/sync-android-assets.mjs
keytool -genkeypair -keystore release.keystore -alias sbimetaverse \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=..."
ANDROID_KEYSTORE_FILE=$PWD/release.keystore \
ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=sbimetaverse ANDROID_KEY_PASSWORD=… \
gradle -p android :app:assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

## Install

Download `SBI-Metaverse-Branch-R76.apk`, open it on the phone and allow
"Install via unknown apps" for your browser/files app when prompted. Its
launcher name is **SBI Metaverse Branch**. It is an unofficial demo build
(not affiliated with State Bank of India), signed with the project's own
release key for sideloading/Play submission.

## Notes carried over from ANDROID_APK.md

- Fresh install starts on **Auto → Low** on phones (web localStorage does not
  migrate; the saved graphics choice then persists inside the app).
- Splash colour matches the web background (`#0a0e1a`) — no white flash.
- The shell holds a wake lock while resumed and uses native immersive bars
  (swipe to reveal); the in-app UI itself is untouched.
- Before calling an APK final, run the §7 ship gate in `../ANDROID_APK.md`
  on physical hardware.
