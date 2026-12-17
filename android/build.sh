#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
SDK=${ANDROID_HOME:-$PWD/build/android-sdk}
TOOLS=${ANDROID_TOOLS:-$SDK/build-tools/36.0.0}
PLATFORM=${ANDROID_PLATFORM:-$SDK/platforms/android-36}
if [[ ! -f "$TOOLS/aapt2" ]]; then TOOLS="$SDK/build-tools_r36_macosx/android-16"; fi
if [[ ! -f "$PLATFORM/android.jar" ]]; then PLATFORM="$SDK/platform-36_r02/android-36"; fi
JAR="$PLATFORM/android.jar"
OUT="$PWD/build/tablet"
mkdir -p "$OUT/classes" "$OUT/dex" release
node_modules/.bin/tsc -p android
node_modules/.bin/vite build --config android/vite.config.mjs
cp android/LICENSE-ZXing "$OUT/web/LICENSE-ZXing"
"$TOOLS/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest android/AndroidManifest.xml -A "$OUT/web" -o "$OUT/unsigned.apk" "$OUT/res.zip"
ZXING=${ZXING_JAR:-$OUT/zxing.jar}
if [[ ! -f "$ZXING" ]]; then
  curl -fsSL https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -o "$ZXING"
fi
echo "8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82  $ZXING" | shasum -a 256 -c -
javac --release 11 -cp "$JAR:$ZXING" -d "$OUT/classes" android/*.java
"$TOOLS/d8" --lib "$JAR" --min-api 29 --output "$OUT/dex" "$OUT"/classes/com/docisin/tablet/preview/*.class "$ZXING"
zip -qj "$OUT/unsigned.apk" "$OUT/dex/classes.dex"
"$TOOLS/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
KEY="$PWD/.android-local"
mkdir -p "$KEY"
chmod 700 "$KEY"
umask 077
if [[ ! -f "$KEY/preview.p12" ]]; then
  openssl rand -hex 32 > "$KEY/password"
  keytool -genkeypair -keystore "$KEY/preview.p12" -storepass:file "$KEY/password" -keyalg RSA -keysize 3072 -alias preview -validity 3650 -dname "CN=DocIsIn Tablet Preview"
fi
APK=release/DocIsIn-Tablet-0.11.1-preview.apk
"$TOOLS/apksigner" sign --ks "$KEY/preview.p12" --ks-pass "file:$KEY/password" --out "$APK" "$OUT/aligned.apk"
"$TOOLS/apksigner" verify --verbose "$APK"
