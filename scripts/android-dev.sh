#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:-}"
env_file="${2:-}"
device="${3:-}"
if [[ "$mode" != build && "$mode" != start ]]; then
  echo "Uso: android-dev.sh build|start <archivo-env> [serial]" >&2
  exit 1
fi
if [[ -z "$env_file" || ! -f "$env_file" ]]; then
  echo "Indica el entorno explicitamente: ENV_FILE=.env.production o ENV_FILE=.env.local" >&2
  exit 1
fi
set -a
source "$env_file"
if [[ -f .env.android-dev.local ]]; then source .env.android-dev.local; fi
set +a
export APP_VARIANT=development EXPO_NO_DOTENV=1
export EXPO_PUBLIC_SUPABASE_OAUTH_REDIRECT_URL=parkit-dev://auth/callback
: "${EXPO_PUBLIC_API_URL:?Falta EXPO_PUBLIC_API_URL en el entorno seleccionado}"
: "${GOOGLE_MAPS_ANDROID_DEV_API_KEY:?Falta GOOGLE_MAPS_ANDROID_DEV_API_KEY en .env.android-dev.local}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export JAVA_HOME="${PARKIT_JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
if [[ ! -x "$JAVA_HOME/bin/java" || ! -d "$ANDROID_HOME/platforms" ]]; then
  echo "Se necesita Java 17 (PARKIT_JAVA_HOME) y un SDK Android completo (ANDROID_HOME)." >&2
  exit 1
fi
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
if [[ -z "$device" ]]; then
  mapfile -t devices < <(adb devices | awk '$2 == "device" {print $1}')
  if [[ ${#devices[@]} != 1 ]]; then
    echo "Conecta un dispositivo autorizado o indica DEVICE=<serial>." >&2
    exit 1
  fi
  device="${devices[0]}"
fi
adb -s "$device" get-state >/dev/null
export ANDROID_SERIAL="$device"
android_user="$(adb -s "$device" shell am get-current-user | tr -d '\r')"
if [[ ! "$android_user" =~ ^[0-9]+$ ]]; then echo "No se pudo resolver el usuario Android activo" >&2; exit 1; fi
adb -s "$device" reverse tcp:8081 tcp:8081
if [[ "$EXPO_PUBLIC_API_URL" == http://localhost:* || "$EXPO_PUBLIC_API_URL" == http://127.0.0.1:* ]]; then
  adb -s "$device" reverse tcp:3000 tcp:3000
  adb -s "$device" reverse tcp:54321 tcp:54321
fi
if [[ "$mode" == build ]]; then
  # android/ es generado: reconstruirlo evita mezclar packages y claves de variantes.
  if [[ -x android/gradlew ]]; then (cd android && ./gradlew --stop >/dev/null 2>&1 || true); fi
  bunx expo prebuild --platform android --clean --no-install
  abi="$(adb -s "$device" shell getprop ro.product.cpu.abi | tr -d '\r')"
  case "$abi" in arm64-v8a|armeabi-v7a|x86|x86_64) ;; *) echo "ABI Android no soportada" >&2; exit 1;; esac
  (cd android && ./gradlew :app:assembleDebug -PreactNativeArchitectures="$abi" -PreactNativeDevServerPort=8081)
  apk=android/app/build/outputs/apk/debug/app-debug.apk
  aapt="$(find "$ANDROID_HOME/build-tools" -name aapt -type f | sort -V | tail -1)"
  if [[ -z "$aapt" ]]; then echo "Falta aapt en Android build-tools" >&2; exit 1; fi
  badging="$("$aapt" dump badging "$apk")"
  if [[ "$badging" != "package: name='com.parkit.mobile.dev'"* ]]; then
    echo "APK inesperada: no se instalara para proteger Parkit release." >&2
    exit 1
  fi
  adb -s "$device" install --user "$android_user" -r "$apk"
  echo "Parkit Dev instalada. Inicia Metro: make dev-usb ENV_FILE=$env_file DEVICE=$device"
else
  if ! adb -s "$device" shell pm path --user "$android_user" com.parkit.mobile.dev | grep -q '^package:'; then
    echo "Instala primero Parkit Dev con make dev-build-usb ENV_FILE=$env_file" >&2
    exit 1
  fi
  if curl -fsS --max-time 1 http://127.0.0.1:8081/status >/dev/null 2>&1; then
    echo "Ya hay un servidor en 8081. Detenelo antes de iniciar Parkit Dev." >&2
    exit 1
  fi
  # Abrir recien cuando Metro responde; nunca lanzar Expo Go ni Parkit release.
  (
    for ((attempt=0; attempt<60; attempt++)); do
      if curl -fsS --max-time 1 http://127.0.0.1:8081/status >/dev/null 2>&1; then
        adb -s "$device" shell am start --user "$android_user" -a android.intent.action.VIEW \
          -d 'parkit-dev://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' \
          -p com.parkit.mobile.dev >/dev/null
        exit 0
      fi
      sleep 1
    done
    echo "Metro no respondio: revisa los errores de arranque." >&2
  ) &
  launcher=$!
  trap 'kill "$launcher" 2>/dev/null || true' EXIT
  bunx expo start --dev-client --localhost --port 8081
fi
