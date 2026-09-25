# Release signing without EAS

`mobile/eas.json` exists with `development`, `preview`, and `production` build
profiles plus a `submit` stub, so EAS is the shortest path to signed artifacts.
This document covers the **alternative** the launch checklist calls for: building
and signing directly from the native projects, with no Expo account.

Both native projects are checked in and buildable today:

- `mobile/ios/Ticket.xcworkspace` (CocoaPods, `ios/Pods` present)
- `mobile/android/` (Gradle wrapper checked in)

Prerequisites: an Apple Developer Program membership for the iOS side, a Google
Play developer account for the Android side, and a machine with Xcode and a
JDK/Android SDK. This is the part only you can do — the steps below assume the
accounts exist.

## iOS

Bundle ID is `app.ticket.mobile`.

1. Open `mobile/ios/Ticket.xcworkspace` (**not** the `.xcodeproj` — the
   workspace is what pulls in the Pods).
2. In the Ticket target → **Signing & Capabilities**:
   - select your Team,
   - set the Bundle Identifier to `app.ticket.mobile`,
   - enable **Automatically manage signing**.
3. Choose the target device or **Any iOS Device** (not a simulator) and run
   **Product → Archive**. Xcode then offers Distribute App, which uploads to
   TestFlight using the App Store Connect API key or your Apple ID session.
4. In TestFlight, the build appears after processing. Submit for review from
   App Store Connect, using the exact build you tested on a device.

If `ios/Pods` is missing or out of date, run `npx pod-install` (or
`cd mobile/ios && pod install`) before opening the workspace.

**Keep the C++17 Podfile block.** The `fmt`/`glog`/`DoubleConversion` pods are
pinned to C++17 because Apple clang 21 rejects `fmt`'s `consteval` under
C++20. Removing it breaks the build. See the README for the same note.

## Android

Package is `app.ticket.mobile`.

**Current state:** `android/app/build.gradle` is still the stock React Native
template — `signingConfigs` defines only `debug`, and `buildTypes.release` is
wired to `signingConfigs.debug` with a "Caution!" comment. Running
`./gradlew bundleRelease` today therefore produces a **debug-signed** bundle,
which Play rejects. Step 3 below is mandatory before any upload.

1. Create an upload keystore (keep the passwords somewhere safe — losing them
   means you can never update the app):

   ```bash
   keytool -genkeypair -v -keystore ~/ticket-upload.keystore \
     -alias ticket-upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Export the four values as environment variables. Do **not** put them in
   `mobile/android/gradle.properties` — that file is tracked in git, so
   passwords typed there are one `git add` away from being committed:

   ```bash
   export TICKET_UPLOAD_STORE_FILE="$HOME/ticket-upload.keystore"
   export TICKET_UPLOAD_KEY_ALIAS=ticket-upload
   export TICKET_UPLOAD_STORE_PASSWORD='...'
   export TICKET_UPLOAD_KEY_PASSWORD='...'
   ```

3. Add a release signing config to `android/app/build.gradle` that reads those
   from the environment, and point `buildTypes.release.signingConfig` at it:

   ```gradle
   signingConfigs {
       debug { /* unchanged */ }
       release {
           storeFile file(System.getenv('TICKET_UPLOAD_STORE_FILE'))
           storePassword System.getenv('TICKET_UPLOAD_STORE_PASSWORD')
           keyAlias System.getenv('TICKET_UPLOAD_KEY_ALIAS')
           keyPassword System.getenv('TICKET_UPLOAD_KEY_PASSWORD')
       }
   }
   buildTypes {
       release {
           signingConfig signingConfigs.release  // was: signingConfigs.debug
           // …shrinkResources / minify settings unchanged
       }
   }
   ```

   Keep the debug config exactly as-is for local work.

4. Build the bundle:

   ```bash
   cd mobile/android && ./gradlew bundleRelease
   ```

   The artifact is `android/app/build/outputs/bundle/release/app-release.aab`.

5. Upload it to Play Console → **Internal testing** first, install from the
   Play track on a physical device, and only then promote to production.

Play App Signing means the key you generate in step 1 is the _upload_ key; Play
holds the app-signing key. If you ever lose the upload key, ask Google to reset
it rather than regenerating a new app.

## Verifying a build before you upload

`npm run bundle` in `mobile/` is **not** a signed artifact — it only proves
Metro resolves the module graph and both native entrypoints export. Use it as a
cheap pre-flight, then produce the real `.ipa`/`.aab` with the steps above.

Before submitting, confirm the dev-only hooks are inert in the release build:

- `mobile/src/auth/devBypass.ts` resolves `DEV_AUTO_LOGIN` to `null` in any
  build where `__DEV__` is false, so the seeded demo coach account cannot
  auto-sign-in a store build. This is gated on the build flag rather than a
  manual "remember to null this out" step.
