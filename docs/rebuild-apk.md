# Rebuilding the Android APK (reconstructed 2026-12-04)
The Capacitor android/ project and the review keystore were never in this repo and were lost with sandbox resets.
Recipe that produced v1.1.47 (signed with a NEW throwaway review key, so it cannot update an APK signed with the old key):
1. JDK 21 (Adoptium), Android cmdline-tools 11076708, sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools".
2. mkdir app && cd app; npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor-community/text-to-speech @capacitor/geolocation@7.1.5   (IMPORTANT: 9.x fails to build; without this plugin GPS/permission buttons do nothing in the APK; v1.1.47 first rebuild missed it)
3. webDir www = repo ROOT static files (app.js, i18n.js, config.js, index.html, style.css, tolls.json, maplibre, offline.js, sw.js, manifest, json). Skip android-build.gradle, tests, docs, proxy, server.
4. capacitor.config.json: appId app.egyptroads.review, appName طرق مصر, webDir www, server.androidScheme https. npx cap add android; npx cap sync android.
5. Manifest: add ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, uses-feature gps required=false; allowBackup=false. strings.xml app_name/title_activity_main = طرق مصر.
6. Java: AppSettingsPlugin (opens app details settings; @CapacitorPlugin name AppSettings, methods open (app details) and openLocationSettings (ACTION_LOCATION_SOURCE_SETTINGS)) and MainActivity calling registerPlugin(AppSettingsPlugin.class) before super.onCreate.
7. app/build.gradle: signingConfigs.review from ../review.keystore (keytool -genkeypair -alias review, pass reviewpass1), versionCode/versionName; ./gradlew assembleRelease --no-daemon (about 3 min; run in steps if the shell has a 2 min limit).
