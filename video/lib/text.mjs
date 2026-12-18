/**
 * Subtitr matni: o'zbek tipografiyasi va bo'laklarga ajratish.
 */

/** o' g' → o‘ g‘ (ilovadagi yozuv bilan bir xil); boshqa tutuq belgisi → ’. */
export function typo(text) {
  return text
    .replace(/([OoGg])['’ʼ`]/g, '$1‘')
    .replace(/(\p{L})'(\p{L})/gu, '$1’$2');
}

/**
 * Jumlani subtitr bo'laklariga ajratadi (har biri ko'pi bilan ~`max` belgi,
 * ikki qatorga sig'adigan). Avval gaplar, keyin vergul/tire bo'yicha.
 */
export function chunks(text, max = 84) {
  const sentences = typo(text)
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+(?=[A-ZА-ЯЎҚҒҲ«"“0-9])/u);
  const out = [];
  for (const s of sentences) splitLong(s, max, out);
  return out;
}

function splitLong(s, max, out) {
  if (s.length <= max) {
    out.push(s);
    return;
  }
  // Eng yaxshi bo'lish nuqtasi: o'rtaga yaqin vergul/tire/«va».
  const mid = s.length / 2;
  let best = -1;
  let bestScore = Infinity;
  const re = /(, |; | — | – |: )|( va )|( yoki )/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const at = m[1] ? m.index + m[1].length : m.index + 1;
    const score = Math.abs(at - mid) + (m[1] ? 0 : 6);
    if (score < bestScore) {
      bestScore = score;
      best = at;
    }
  }
  if (best < 12 || best > s.length - 12) {
    // Vergul yo'q — so'z chegarasida o'rtadan.
    best = s.lastIndexOf(' ', Math.round(mid));
    if (best < 12) {
      out.push(s);
      return;
    }
  }
  splitLong(s.slice(0, best).trim(), max, out);
  splitLong(s.slice(best).trim(), max, out);
}

/** Bo'laklarga vaqt: jumla davomiyligi uzunlikka mutanosib bo'linadi. */
export function timedChunks(text, start, duration, max) {
  const parts = chunks(text, max);
  const weights = parts.map((p) => p.length + 8);
  const sum = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return parts.map((p, i) => {
    const d = (duration * weights[i]) / sum;
    const c = { start: t, end: t + d, text: p };
    t += d;
    return c;
  });
}
