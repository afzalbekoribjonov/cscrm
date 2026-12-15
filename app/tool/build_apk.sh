#!/usr/bin/env bash
#
# CSCRM ilovasini yig'adi — kalitlar bilan.
#
# Ishga tushirish (`app/` papkasidan):
#     bash tool/build_apk.sh            # prod
#     bash tool/build_apk.sh dev        # dev
#
# NEGA SKRIPT KERAK. Firebase kalitlari kodda emas, `env/*.json` da va
# ular build vaqtida `--dart-define-from-file` orqali uzatiladi. Bayroq
# UNUTILSA, `flutter build apk` baribir muvaffaqiyatli tugaydi — faqat
# natijadagi ilova kalitsiz bo'ladi va qurilmada "Serverga ulanib
# bo'lmadi" deb ochiladi. Ya'ni xato yig'ish paytida emas, foydalanuvchi
# qo'lida ko'rinadi.
#
# Shu sabab bu yerda yig'ishdan KEYIN tekshiruv ham bor: tayyor APK
# ichida loyiha identifikatori bormi. Bo'lmasa skript yiqiladi va
# kalitsiz APK tarqatilmaydi.
#
# BUILD RAQAMI (2026-12-10). Har yig'ishda o'zi oshadi: sana va vaqt —
# `yyMMddHH` + daqiqaning o'nligi (masalan 2026-12-10 14:37 → 261210143).
# Ilova bu raqamni serverga aytadi va server "yangi versiya" haqidagi
# xabarni faqat undan eski ilovalarga yuboradi. Android ham faqat
# kattaroq raqamli APK'ni ustidan o'rnatadi. Chegara: 2 100 000 000 —
# bu sxema 2099-yilgacha yetadi. Qo'lda berish: BUILD_NUMBER=... bash ...
#
# Versiya nomi (1.1.0) — pubspec.yaml dagi `version:` dan.

set -euo pipefail

ENV_NAME="${1:-prod}"
ENV_FILE="env/${ENV_NAME}.json"
APK="build/app/outputs/flutter-apk/app-release.apk"

if [ ! -f "$ENV_FILE" ]; then
  echo "XATO: $ENV_FILE topilmadi." >&2
  echo "Namuna: env/example.json — undan nusxa olib to'ldiring." >&2
  exit 1
fi

PROJECT_ID="$(node -e "process.stdout.write(require('./$ENV_FILE').FIREBASE_PROJECT_ID || '')")"
if [ -z "$PROJECT_ID" ]; then
  echo "XATO: $ENV_FILE ichida FIREBASE_PROJECT_ID yo'q." >&2
  exit 1
fi

# Litsenziya imzosi (2026-12-11 dan Ed25519): ilovaga faqat OCHIQ kalit.
# Busiz ilova obuna javobini tekshirmay qabul qilardi; eski HMAC kaliti esa
# ilova ichida turib, APK'dan chiqarib olinishi mumkin edi.
read_env() { node -e "process.stdout.write(String(require('./$ENV_FILE')['$1'] || ''))"; }
if [ "$ENV_NAME" = "prod" ]; then
  if [ -z "$(read_env LICENSE_PUBLIC_KEY)" ]; then
    echo "XATO: $ENV_FILE ichida LICENSE_PUBLIC_KEY yo'q." >&2
    echo "Olish (backend/ papkasidan): npm run license-keys -- --public .env" >&2
    exit 1
  fi
  if [ -n "$(read_env LICENSE_SIGNING_SECRET)" ]; then
    echo "XATO: $ENV_FILE ichida LICENSE_SIGNING_SECRET bor — u endi ilovaga" >&2
    echo "berilmaydi (APK'dan chiqarib olinadi). Fayldan olib tashlang." >&2
    exit 1
  fi
fi

VERSION_NAME="$(sed -n 's/^version:[[:space:]]*\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' pubspec.yaml | head -n 1)"
if [ -z "$VERSION_NAME" ]; then
  echo "XATO: pubspec.yaml da 'version: X.Y.Z' topilmadi." >&2
  exit 1
fi

# Bitta `date` chaqiruvi — soat almashinuvida raqam orqaga ketmasin.
STAMP="$(date +%y%m%d%H%M)"
BUILD_NUMBER="${BUILD_NUMBER:-${STAMP:0:8}$(( 10#${STAMP:8:2} / 10 ))}"
if ! [[ "$BUILD_NUMBER" =~ ^[1-9][0-9]{0,9}$ ]] || [ "$BUILD_NUMBER" -gt 2100000000 ]; then
  echo "XATO: build raqami noto'g'ri: $BUILD_NUMBER (1..2100000000)." >&2
  exit 1
fi

echo "Yig'ilmoqda: $ENV_NAME ($PROJECT_ID) — CSCRM $VERSION_NAME ($BUILD_NUMBER)"
flutter build apk --release \
  --dart-define-from-file="$ENV_FILE" \
  --build-name="$VERSION_NAME" \
  --build-number="$BUILD_NUMBER"

# --- Tekshiruv ---
#
# Kalitlar AOT snapshot ichiga matn sifatida tushadi. Loyiha
# identifikatori topilmasa, demak bayroq ishlamagan.
if ! grep -aq "$PROJECT_ID" "$APK"; then
  echo >&2
  echo "XATO: tayyor APK ichida '$PROJECT_ID' topilmadi." >&2
  echo "Ilova kalitsiz yig'ilgan — bunday APK'ni tarqatmang." >&2
  exit 1
fi

# Bot versiyani fayl nomidan o'qiydi: cscrm-<versiya>-<build>.apk
OUT="build/cscrm-${VERSION_NAME}-${BUILD_NUMBER}.apk"
cp "$APK" "$OUT"

SIZE="$(du -m "$OUT" | cut -f1)"
echo "Tayyor: $OUT (${SIZE} MB) — kalitlar joyida."
if [ "$ENV_NAME" = "prod" ]; then
  echo
  echo "Tarqatish:"
  echo "  1. Faylni Telegram'da CSCRM botiga yuboring (izohiga yangiliklarni yozing)."
  echo "  2. Bot javobidagi «Eʼlon qilish» tugmasini bosing — yoki panel → Telegram bot."
  echo "     Eski ilovalarga bildirishnoma boradi, 🔔 da «Yuklab olish» chiqadi."
fi
