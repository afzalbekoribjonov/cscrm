import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify as cryptoVerify, type ECDH } from 'node:crypto';
import { describe, it } from 'node:test';

import {
  deriveVapidKeys,
  encryptPayload,
  isAllowedEndpoint,
  isValidKeys,
  MAX_PLAINTEXT,
  messageBytes,
  sendWebPush,
  subscriptionId,
  vapidAuthorization,
} from './webpush.js';

const fromB64u = (s: string) => Buffer.from(s, 'base64url');
const hmac = (k: Buffer, d: Buffer) => createHmac('sha256', k).update(d).digest();

/** Qurilma tomoni (brauzer qiladigan ish) — RFC 8291 bo'yicha ochish. */
function decrypt(msg: Buffer, ua: ECDH, auth: Buffer): Buffer {
  const salt = msg.subarray(0, 16);
  const idlen = msg[20]!;
  const asPublic = msg.subarray(21, 21 + idlen);
  const ct = msg.subarray(21 + idlen);
  const secret = ua.computeSecret(asPublic);
  const prkKey = hmac(auth, secret);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), ua.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2); // oxirgi yozuv ajratkichi
  return plain.subarray(0, plain.length - 1);
}

describe('encryptPayload — RFC 8291, A-ilova (rasmiy namuna)', () => {
  it('namunadagi shifrlangan xabarni bayt-baytigacha takrorlaydi', () => {
    const out = encryptPayload(
      Buffer.from('When I grow up, I want to be a watermelon', 'utf8'),
      fromB64u('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'),
      fromB64u('BTBZMqHH6r4Tts7J_aSIgg'),
      {
        salt: fromB64u('DGv6ra1nlYgDCS1FRnbzlw'),
        asPrivate: fromB64u('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
      },
    );
    assert.equal(
      out.toString('base64url'),
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('qurilma o\'z maxfiy kaliti bilan ochadi (aylana sinov)', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = Buffer.alloc(16, 7);
    const text = '{"title":"Salom","body":"Oʻzbekcha matn ✓"}';
    const out = encryptPayload(Buffer.from(text), ua.getPublicKey(), auth);
    // Sarlavha: salt(16) + rs=4096 + idlen=65 + ochiq kalit
    assert.equal(out.readUInt32BE(16), 4096);
    assert.equal(out[20], 65);
    assert.equal(decrypt(out, ua, auth).toString('utf8'), text);
    // Har xabar — yangi salt va kalit: bir xil matn ikki xil ko'rinadi.
    assert.notEqual(encryptPayload(Buffer.from(text), ua.getPublicKey(), auth).toString('hex'), out.toString('hex'));
    // Begona qurilma ocha olmaydi.
    const other = createECDH('prime256v1');
    other.generateKeys();
    assert.throws(() => decrypt(out, other, auth));
  });

  it('juda uzun xabar rad etiladi', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    assert.throws(() => encryptPayload(Buffer.alloc(MAX_PLAINTEXT + 1), ua.getPublicKey(), Buffer.alloc(16)));
  });
});

describe('VAPID (RFC 8292)', () => {
  const keys = deriveVapidKeys(Buffer.from('maxfiy-material-namuna'));

  it('kalit bir xil materialdan doim bir xil (deploy\'dan keyin obunalar saqlanadi)', () => {
    assert.equal(deriveVapidKeys(Buffer.from('maxfiy-material-namuna')).publicKey, keys.publicKey);
    assert.notEqual(deriveVapidKeys(Buffer.from('boshqa')).publicKey, keys.publicKey);
    assert.equal(fromB64u(keys.publicKey).length, 65);
  });

  it('JWT imzosi ochiq kalit bilan tasdiqlanadi; aud — push xizmati manzili', () => {
    const now = Date.UTC(2026, 11, 14);
    const header = vapidAuthorization('https://web.push.apple.com/QGuS7?x=1', keys, now);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    assert.ok(m);
    const [, h, p, s, k] = m;
    assert.equal(k, keys.publicKey);
    const payload = JSON.parse(fromB64u(p!).toString('utf8'));
    assert.equal(payload.aud, 'https://web.push.apple.com');
    assert.equal(payload.sub, 'https://cscrm.uz');
    assert.ok(payload.exp > now / 1000 && payload.exp <= now / 1000 + 24 * 3600);
    const pub = fromB64u(keys.publicKey);
    const publicKey = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') },
      format: 'jwk',
    });
    assert.ok(cryptoVerify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, fromB64u(s!)));
  });
});

describe('obuna tekshiruvi', () => {
  it('faqat ma\'lum push xizmatlari (SSRF himoyasi)', () => {
    assert.ok(isAllowedEndpoint('https://web.push.apple.com/QGuS7'));
    assert.ok(isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/abc'));
    assert.ok(isAllowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
    assert.ok(isAllowedEndpoint('https://wns2-db5p.notify.windows.com/w/?token=x'));
    assert.equal(isAllowedEndpoint('http://web.push.apple.com/x'), false);
    assert.equal(isAllowedEndpoint('https://web.push.apple.com:8443/x'), false);
    assert.equal(isAllowedEndpoint('https://169.254.169.254/latest'), false);
    assert.equal(isAllowedEndpoint('https://web.push.apple.com.evil.com/x'), false);
    assert.equal(isAllowedEndpoint('https://user:pw@fcm.googleapis.com/x'), false);
    assert.equal(isAllowedEndpoint('nonsense'), false);
  });

  it('kalitlar: 65 baytlik ochiq kalit va 16 baytlik sir', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    assert.ok(isValidKeys({ p256dh: ua.getPublicKey().toString('base64url'), auth: Buffer.alloc(16).toString('base64url') }));
    assert.equal(isValidKeys({ p256dh: 'abc', auth: Buffer.alloc(16).toString('base64url') }), false);
    assert.equal(isValidKeys({ p256dh: ua.getPublicKey().toString('base64url'), auth: 'abc' }), false);
  });

  it('baza kaliti — manzil xeshi, ruxsat etilgan belgilar', () => {
    assert.match(subscriptionId('https://web.push.apple.com/a.b#c$d'), /^[0-9a-f]{40}$/);
  });

  it('uzun xabar matni qisqartiriladi, sarlavha saqlanadi', () => {
    const bytes = messageBytes({ title: 'Yangilik', body: 'x'.repeat(10_000) });
    assert.ok(bytes.length <= MAX_PLAINTEXT);
    assert.equal(JSON.parse(bytes.toString('utf8')).title, 'Yangilik');
  });
});

describe('sendWebPush', () => {
  const keys = deriveVapidKeys(Buffer.from('k'));
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const sub = {
    endpoint: 'https://web.push.apple.com/abc',
    keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') },
  };
  const fake = (status: number) =>
    (async (_url: unknown, init?: RequestInit) => {
      const h = init?.headers as Record<string, string>;
      assert.equal(h['Content-Encoding'], 'aes128gcm');
      assert.match(h.Authorization!, /^vapid t=/);
      return new Response(null, { status });
    }) as typeof fetch;

  it('201 — yetkazildi; 410/404 — obuna bekor; 500 — vaqtinchalik xato', async () => {
    assert.equal(await sendWebPush(sub, { title: 't', body: 'b' }, keys, { fetchImpl: fake(201) }), 'ok');
    assert.equal(await sendWebPush(sub, { title: 't', body: 'b' }, keys, { fetchImpl: fake(410) }), 'gone');
    assert.equal(await sendWebPush(sub, { title: 't', body: 'b' }, keys, { fetchImpl: fake(404) }), 'gone');
    assert.equal(await sendWebPush(sub, { title: 't', body: 'b' }, keys, { fetchImpl: fake(500) }), 'failed');
  });

  it('ruxsat etilmagan manzilga so\'rov umuman yuborilmaydi', async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response(null, { status: 201 });
    }) as typeof fetch;
    assert.equal(await sendWebPush({ ...sub, endpoint: 'https://example.com/x' }, { title: 't', body: 'b' }, keys, { fetchImpl: spy }), 'gone');
    assert.equal(called, false);
  });
});
