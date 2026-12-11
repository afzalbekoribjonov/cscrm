#!/usr/bin/env node
// Litsenziya imzosi uchun Ed25519 kalit juftligi.
//
//   npm run license-keys                    — yangi juftlik: ikkalasini chiqaradi
//   npm run license-keys -- --write .env    — yangi juftlik: MAXFIY kalitni
//                                             faylga yozadi (ekranga chiqarmaydi)
//   npm run license-keys -- --public .env   — fayldagi maxfiy kalitdan ochiq
//                                             kalitni qayta chiqaradi
//
// MAXFIY kalit (LICENSE_ED25519_PRIVATE_KEY) — faqat serverda: Render
// sozlamasi va mahalliy backend/.env. Git'ga, ilovaga, chatga tushmaydi.
// OCHIQ kalit (LICENSE_PUBLIC_KEY) — ilova va veb-versiya yig'ilganda
// beriladi (`app/env/*.json`, render.yaml). U sir emas: undan imzo yasab
// bo'lmaydi, faqat tekshirish mumkin.
//
// Kalit almashtirilsa: serverga yangi maxfiy kalit, ilova va vebga yangi
// ochiq kalit — eski ochiq kalitli ilovalar obuna javobini qabul qilmay
// qoladi (keshdagi holat bilan ishlayveradi), shuning uchun almashtirish
// faqat kalit sizib chiqqanda.

import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const NAME = 'LICENSE_ED25519_PRIVATE_KEY';

function publicOf(privateKey) {
  // JWK `x` — 32 baytli ochiq kalit, base64url (ilova shu ko'rinishda kutadi).
  return createPublicKey(privateKey).export({ format: 'jwk' }).x;
}

function readKeyFrom(file) {
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${NAME}=`));
  const value = line?.slice(NAME.length + 1).trim();
  if (!value) throw new Error(`${file} ichida ${NAME} yo'q.`);
  return createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' });
}

const [mode, file] = process.argv.slice(2);

if (mode === '--public') {
  if (!file) throw new Error('Fayl ko\'rsatilmagan: --public .env');
  console.log(`LICENSE_PUBLIC_KEY=${publicOf(readKeyFrom(file))}`);
  process.exit(0);
}

const { privateKey } = generateKeyPairSync('ed25519');
const privateB64 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicKey = publicOf(privateKey);

if (mode === '--write') {
  if (!file) throw new Error('Fayl ko\'rsatilmagan: --write .env');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (text.split(/\r?\n/).some((l) => l.startsWith(`${NAME}=`) && l.length > NAME.length + 1)) {
    // Ustidan yozilmaydi: jonli ilovalar eski kalitning ochiq qismini biladi.
    console.error(`${file} ichida ${NAME} allaqachon bor — o'zgartirilmadi.`);
    console.error(`Ochiq kalitni ko'rish: npm run license-keys -- --public ${file}`);
    process.exit(1);
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const prefix = text.length === 0 || text.endsWith('\n') ? '' : eol;
  writeFileSync(
    file,
    `${text}${prefix}${eol}# Litsenziya Ed25519 maxfiy kaliti (npm run license-keys). Render'ga ham shu qiymat.${eol}${NAME}=${privateB64}${eol}`,
  );
  console.log(`Maxfiy kalit ${file} ga yozildi (ekranga chiqarilmadi).`);
  console.log(`LICENSE_PUBLIC_KEY=${publicKey}`);
  process.exit(0);
}

console.log('Serverga (Render → Environment, maxfiy):');
console.log(`${NAME}=${privateB64}`);
console.log();
console.log('Ilova va veb-versiyaga (ochiq):');
console.log(`LICENSE_PUBLIC_KEY=${publicKey}`);
