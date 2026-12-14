import { describe, expect, it } from 'vitest';

import { foldText, foldWords, includesAllWords } from './text';

describe('foldText — qidiruv uchun buklash', () => {
  it('kirill va lotin bir xil', () => {
    expect(foldText('Ғолиб')).toBe('golib');
    expect(foldText("G'olib")).toBe('golib');
    expect(foldText('Gʻolib')).toBe('golib');
    expect(foldText('Ўрмон')).toBe('ormon');
    expect(foldText("O'rmon")).toBe('ormon');
    expect(foldText('Шаҳноза')).toBe('shahnoza');
    expect(foldText('Чиқим')).toBe('chiqim');
    expect(foldText('Юнусобод')).toBe('yunusobod');
  });

  it('tutuq belgisining barcha shakli olib tashlanadi', () => {
    for (const a of ["'", 'ʻ', 'ʼ', '`', '‘', '’']) expect(foldText(`to${a}lov`)).toBe('tolov');
  });

  it('bo\'sh joylar siqiladi, kichik harf', () => {
    expect(foldText('  Kassa   JURNALI ')).toBe('kassa jurnali');
  });

  it('so\'zlarga ajratish va hamma so\'z borligi', () => {
    expect(foldWords("Qarz to'landi, 120 000!")).toEqual(['qarz', 'tolandi', '120', '000']);
    expect(includesAllWords('Mijozdan olib kelindi', 'kelindi olib')).toBe(true);
    expect(includesAllWords('Mijozdan olib kelindi', 'topshirildi')).toBe(false);
    expect(includesAllWords('abc', '   ')).toBe(false);
  });
});
