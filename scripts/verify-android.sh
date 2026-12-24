#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
: "${ANDROID_HOME:?Set ANDROID_HOME}"
: "${PUBLISH:=false}"
: "${EXPECTED_SHA256:=}"
APKSIGNER=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort | tail -n 1)
APP_VER=$(node -p "require('./app.json').version")
OUT="${1:-$PWD/dist}"
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
cd android/app/build/outputs/apk/release
expected=$(printf '%s' "$EXPECTED_SHA256" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
if [[ "$PUBLISH" == true && ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Задайте AIR_RELEASE_CERT_SHA256 для сертификата выпуска"
  exit 1
fi
for abi in arm64-v8a armeabi-v7a universal; do
  apk="app-$abi-release.apk"
  [[ -s "$apk" ]] || { echo "Отсутствует $apk"; exit 1; }
  cert=$("$APKSIGNER" verify --print-certs "$apk")
  if [[ "$cert" == *"CN=Android Debug"* ]]; then
    echo "$apk uses the local debug certificate"
  fi
  if [[ "$PUBLISH" == true ]]; then
    actual=$(sed -n 's/^Signer #[0-9]* certificate SHA-256 digest: //p' <<< "$cert" | tr '[:upper:]' '[:lower:]')
    if [[ "$actual" != "$expected" || "$cert" == *"CN=Android Debug"* ]]; then
      echo "Неверный сертификат $apk"
      exit 1
    fi
  fi
  libs=$(unzip -Z1 "$apk" | grep '^lib/.*\.so$')
  targets="$abi"
  if [[ "$abi" == universal ]]; then targets="arm64-v8a armeabi-v7a"; fi
  actual_abis=$(cut -d/ -f2 <<< "$libs" | sort -u | paste -sd ' ' -)
  [[ "$actual_abis" == "$targets" ]] || { echo "Неверный состав ABI в $apk"; exit 1; }
  for arch in $targets; do
    for lib in appmodules ReactNativeVideo reactnative hermesvm; do
      grep -Fxq "lib/$arch/lib$lib.so" <<< "$libs" || exit 1
    done
  done
done

for abi in arm64-v8a armeabi-v7a universal; do
  cp "app-$abi-release.apk" "$OUT/hdrezka-air-$APP_VER-$abi.apk"
done
cd "$OUT"
shasum -a 256 hdrezka-air-"$APP_VER"-{arm64-v8a,armeabi-v7a,universal}.apk > checksums.sha256
shasum -a 256 -c checksums.sha256
