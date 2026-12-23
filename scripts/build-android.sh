#!/usr/bin/env bash
set -euo pipefail

# Kare Bulmaca - Android APK & Play Store (.aab) Build Helper
# Usage:
#   TWA mode (Google Play TWA): ./scripts/build-android.sh twa https://alanadiniz.com
#   Capacitor offline APK mode: ./scripts/build-android.sh capacitor

MODE="${1:-capacitor}"
APP_ORIGIN="${2:-https://ais-pre-4m7pkmcqsgeom5vmm7ceo5-299235349046.europe-west2.run.app}"

echo "==> 1. Web derlemesi alınıyor (npm run build)..."
npm run build

if [ "$MODE" = "twa" ]; then
  echo "==> 2. Bubblewrap TWA ile .apk ve .aab üretiliyor ($APP_ORIGIN)..."
  npx @bubblewrap/cli init --manifest="${APP_ORIGIN%/}/manifest.webmanifest"
  npx @bubblewrap/cli build
  echo "==> Tamamlandı! app-release-signed.apk ve app-release-bundle.aab oluşturuldu."
  echo "==> SHA-256 parmak izi için: keytool -list -v -keystore android.keystore -alias karebulmaca"
else
  echo "==> 2. Capacitor Android projesi hazırlanıyor..."
  if [ ! -d "android" ]; then
    npm install @capacitor/core @capacitor/cli @capacitor/android
    npx cap add android
  fi
  npx cap sync android
  echo "==> 3. Android Gradle APK derlemesi başlatılıyor..."
  if [ -d "android" ]; then
    (cd android && ./gradlew assembleRelease || ./gradlew assembleDebug)
  fi
  echo "==> Tamamlandı! APK çıktısı android/app/build/outputs/apk/ altında."
fi
