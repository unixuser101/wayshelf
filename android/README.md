# The Android app

A small app that opens a hosted Wayshelf full screen through the phone's browser (a
[Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity)). It has no code of its own and keeps
no data: the books are in the browser's storage, as they are without it.

To install ours, see [`docs/ANDROID.md`](../docs/ANDROID.md).

## Build one for your own Wayshelf

It only works for the website it was built for, so yours needs your own address, id and signing key. If you give it to other
people, it also needs its own name and icons: see [`BRAND.md`](../BRAND.md).

You need a Java 17 JDK, Gradle 9 and the Android SDK (`ANDROID_HOME`), with its licence accepted.

1. In `gradle.properties`, set your host, the path Wayshelf is at, and an application id of your own.
2. Make a signing key, and keep it and its password **out of this folder, with a copy somewhere safe**. Without it you can
   never update the app:

   ```
   keytool -genkeypair -keystore my.jks -alias wayshelf -keyalg RSA -keysize 4096 -validity 10950
   ```

3. Write a file, also outside this folder, with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`, one `name=value`
   to a line, and put its path in the environment variable `WAYSHELF_SIGNING`.
4. Run `gradle assembleRelease` here. The app is `app/build/outputs/apk/release/app-release.apk`.
5. Run `apksigner verify --print-certs` on it for the certificate's SHA-256, and put this on your website, at the root of the
   host, as `/.well-known/assetlinks.json`. Without it the app shows an address bar:

   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "your.application.id",
       "sha256_cert_fingerprints": ["AA:BB:..."]
     }
   }]
   ```

For each new version, raise `versionCode` in `app/build.gradle` and sign it with the same key.
