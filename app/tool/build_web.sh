#!/usr/bin/env bash
#
# work.cscrm.uz — CSCRM veb-versiyasini yig'adi (iPhone foydalanuvchilari
# uchun; Android ilova bilan BITTA kod, bir xil ko'rinish).
#
# Render (Static Site, render.yaml → cscrm-work) shu skriptni ishga
# tushiradi: Flutter o'rnatilmagan bo'lsa, kerakli versiyasini o'zi oladi,
# sozlamalarni muhit o'zgaruvchilaridan yig'adi va `build/web` ni tayyorlaydi.
#
# Mahalliy kompyuterda (`app/` papkasidan):
#     bash tool/build_web.sh                 # env/prod.json dan
#     WEB_ENV_FILE=env/dev.json bash tool/build_web.sh
#
# XAVFSIZLIK. Veb-versiyaning butun kodi brauzerda ochiq — unga faqat OCHIQ
# qiymatlar tushadi: Firebase veb identifikatorlari (ular baribir ochiq),
# API manzili va litsenziya imzosining OCHIQ kaliti. Maxfiy narsa
# (LICENSE_SIGNING_SECRET va h.k.) berilsa, skript yig'ishni to'xtatadi.
# Ma'lumotlarni himoya qilish — serverda va Firebase qoidalarida.

set -euo pipefail
cd "$(dirname "$0")/.."

FLUTTER_VERSION="${FLUTTER_VERSION:-3.27.4}"
REQUIRED_KEYS=(
  FIREBASE_PROJECT_ID
  FIREBASE_DATABASE_URL
  FIREBASE_STORAGE_BUCKET
  FIREBASE_MESSAGING_SENDER_ID
  FIREBASE_WEB_API_KEY
  FIREBASE_WEB_APP_ID
  FIREBASE_WEB_AUTH_DOMAIN
  API_BASE_URL
  LICENSE_PUBLIC_KEY
)
# Veb bundlega HECH QACHON tushmasligi kerak bo'lganlar.
FORBIDDEN_KEYS=(LICENSE_SIGNING_SECRET LICENSE_ED25519_PRIVATE_KEY FIREBASE_SERVICE_ACCOUNT TELEGRAM_BOT_TOKEN)

fail() { echo "XATO: $*" >&2; exit 1; }

# --- 1. Flutter ---
if ! command -v flutter >/dev/null 2>&1; then
  for tool in git curl unzip; do
    command -v "$tool" >/dev/null 2>&1 || fail "'$tool' topilmadi — Flutter'ni o'rnatib bo'lmaydi."
  done
  FLUTTER_HOME="${FLUTTER_HOME:-$HOME/flutter-$FLUTTER_VERSION}"
  if [ ! -x "$FLUTTER_HOME/bin/flutter" ]; then
    echo "Flutter $FLUTTER_VERSION yuklanmoqda (rasmiy repozitoriy)…"
    git clone --quiet --depth 1 --branch "$FLUTTER_VERSION" \
      https://github.com/flutter/flutter.git "$FLUTTER_HOME"
  fi
  export PATH="$FLUTTER_HOME/bin:$PATH"
fi
export CI=true
flutter config --no-analytics >/dev/null 2>&1 || true
flutter --version | head -n 1

# --- 2. Sozlamalar ---
mkdir -p build
CONFIG="build/web-env.json"
SOURCE="${WEB_ENV_FILE:-}"
if [ -z "$SOURCE" ] && [ -z "${RENDER:-}" ] && [ -f env/prod.json ]; then
  SOURCE="env/prod.json"
fi

value_of() {
  # Fayldan yoki muhit o'zgaruvchisidan.
  if [ -n "$SOURCE" ]; then
    node -e "process.stdout.write(String(require(require('path').resolve('$SOURCE'))['$1'] ?? ''))"
  else
    printenv "$1" || true
  fi
}

for key in "${FORBIDDEN_KEYS[@]}"; do
  if [ -n "$(value_of "$key")" ]; then
    fail "$key veb-versiyaga berilmasin — u brauzerda hammaga ochiq bo'lib qoladi."
  fi
done

{
  echo "{"
  first=1
  for key in "${REQUIRED_KEYS[@]}"; do
    value="$(value_of "$key")"
    [ -n "$value" ] || fail "$key berilmagan (manba: ${SOURCE:-Render sozlamalari})."
    # Faqat xavfsiz belgilar: JSON'ni buzmasin va kutilmagan narsa kirmasin.
    [[ "$value" =~ ^[A-Za-z0-9:/._@-]+$ ]] || fail "$key qiymatida ruxsat etilmagan belgi bor."
    [ $first -eq 1 ] || echo ","
    printf '  "%s": "%s"' "$key" "$value"
    first=0
  done
  echo
  echo "}"
} > "$CONFIG"

API="$(value_of API_BASE_URL)"
[[ "$API" == https://* ]] || [ -n "${ALLOW_HTTP_API:-}" ] || fail "API_BASE_URL https:// bilan boshlanishi kerak."

# --- 3. Versiya ---
VERSION_NAME="$(sed -n 's/^version:[[:space:]]*\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' pubspec.yaml | head -n 1)"
[ -n "$VERSION_NAME" ] || fail "pubspec.yaml da 'version: X.Y.Z' topilmadi."
STAMP="$(date -u +%y%m%d%H%M)"
BUILD_NUMBER="${BUILD_NUMBER:-${STAMP:0:8}$(( 10#${STAMP:8:2} / 10 ))}"

# --- 4. Yig'ish ---
#   --csp                   — kod ichida eval yo'q (qat'iy CSP bilan ishlaydi)
#   --no-web-resources-cdn  — CanvasKit o'z serverimizdan, tashqi CDN'dan emas
#   --pwa-strategy=none     — service worker yo'q: eski versiya keshda qolmaydi
echo "Yig'ilmoqda: CSCRM veb $VERSION_NAME ($BUILD_NUMBER)"
flutter build web --release \
  --csp \
  --no-web-resources-cdn \
  --pwa-strategy=none \
  --no-source-maps \
  --dart-define-from-file="$CONFIG" \
  --build-name="$VERSION_NAME" \
  --build-number="$BUILD_NUMBER"
rm -f "$CONFIG"

# Firebase JS SDK versiyasi — FlutterFire (firebase_core_web) sinagan versiya.
# web/firebase_loader.js uni shu yerdan oladi (qarang: o'sha fayldagi izoh).
CORE_WEB_URI="$(grep -o '"rootUri": *"[^"]*/firebase_core_web-[^"]*"' .dart_tool/package_config.json | head -n 1 | sed 's/.*"rootUri": *"//; s/"$//')"
CORE_WEB_DIR="${CORE_WEB_URI#file://}"
[[ "$CORE_WEB_DIR" =~ ^/[A-Za-z]:/ ]] && CORE_WEB_DIR="${CORE_WEB_DIR:1}"   # Windows
FIREBASE_JS_SDK_VERSION="$(sed -n "s/.*supportedFirebaseJsSdkVersion = '\([0-9.]*\)'.*/\1/p" "$CORE_WEB_DIR/lib/src/firebase_sdk_version.dart" 2>/dev/null | head -n 1)"
[[ "$FIREBASE_JS_SDK_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Firebase JS SDK versiyasi aniqlanmadi ($CORE_WEB_DIR)."
sed -i "s/__FIREBASE_JS_SDK_VERSION__/$FIREBASE_JS_SDK_VERSION/" build/web/firebase_loader.js
grep -q "firebasejs/' + version" build/web/firebase_loader.js || fail "firebase_loader.js buzilgan."
grep -q "__FIREBASE_JS_SDK_VERSION__" build/web/firebase_loader.js && fail "firebase_loader.js ga versiya qo'yilmadi."
echo "Firebase JS SDK: $FIREBASE_JS_SDK_VERSION"

# --- 5. Tekshiruv ---
OUT="build/web"
for f in index.html main.dart.js flutter_bootstrap.js firebase_loader.js manifest.json canvaskit/canvaskit.wasm icons/apple-touch-icon.png; do
  [ -f "$OUT/$f" ] || fail "$OUT/$f yo'q — yig'ish to'liq emas."
done
rm -f "$OUT/flutter_service_worker.js"
# Dvigatelning nosozlik belgilari — brauzer ularni yuklamaydi, saytga keraksiz.
find "$OUT" -name '*.symbols' -delete
PROJECT_ID="$(value_of FIREBASE_PROJECT_ID)"
grep -q "$PROJECT_ID" "$OUT/main.dart.js" || fail "main.dart.js ichida sozlamalar yo'q."

SIZE="$(du -sm "$OUT" | cut -f1)"
echo "Tayyor: $OUT (${SIZE} MB)"
