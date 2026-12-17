import { describe, expect, it } from 'vitest';

import { parseSiteSettings } from './use-download';

describe('parseSiteSettings — saytdagi «Yuklab olish»', () => {
  it("bot tayyor: versiya va hajm o'qiladi", () => {
    const r = parseSiteSettings({
      ok: true,
      app: { status: 'ready', version: '1.1.0', sizeMb: 60.5, publishedAt: 1_765_800_000_000 },
      download: { url: '' },
    });
    expect(r.app).toEqual({ status: 'ready', version: '1.1.0', sizeMb: 60.5, publishedAt: 1_765_800_000_000 });
    expect(r.fallbackUrl).toBe('');
  });

  it("noma'lum holat yoki buzuq javob — app null (tugma baribir ishlaydi)", () => {
    expect(parseSiteSettings({ app: { status: 'boshqa' } }).app).toBeNull();
    expect(parseSiteSettings(null).app).toBeNull();
    expect(parseSiteSettings('matn').app).toBeNull();
    expect(parseSiteSettings({}).fallbackUrl).toBe('');
  });

  it("bo'sh versiya va 0 hajm ko'rsatilmaydi", () => {
    const r = parseSiteSettings({ app: { status: 'ready', version: '', sizeMb: 0, publishedAt: null } });
    expect(r.app).toEqual({ status: 'ready', version: null, sizeMb: null, publishedAt: null });
  });

  it('zaxira havola faqat http(s) bo\'lsa olinadi — href\'ga boshqa sxema tushmaydi', () => {
    expect(parseSiteSettings({ download: { url: ' https://drive.example/cscrm.apk ' } }).fallbackUrl).toBe(
      'https://drive.example/cscrm.apk',
    );
    expect(parseSiteSettings({ download: { url: 'javascript:alert(1)' } }).fallbackUrl).toBe('');
    expect(parseSiteSettings({ download: { url: 42 } }).fallbackUrl).toBe('');
  });
});
