"""
CSCRM video darslari — kompozitor.

Yozib olingan ekran kadrlari (CDP screencast) va harakatlar jurnalidan
tayyor video yig'adi: fon, telefon/brauzer ramkasi, silliq kamera
(yaqinlashish), sichqoncha/barmoq izlari, qadamlar paneli, subtitrlar,
kirish va yakuniy kadrlar. Kadrlar ffmpeg'ga uzatiladi.

    python compose.py timeline.json out.mp4

Tezlik uchun: har bir sahna kattaroq "kanvas"da (R marta) bir marta
chiziladi; ekran tarkibi faqat yangi kadr kelganda yangilanadi; kamera —
kanvasdan bitta affin o'zgartirish. O'zgarmagan kadrlar qayta ishlatiladi.
"""

import json
import math
import os
import subprocess
import sys
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REPO = os.path.dirname(ROOT)
FONTS = os.path.join(REPO, "app", "assets", "fonts", "inter")
LOGO = os.path.join(REPO, "app", "assets", "icon", "logo.png")

# Brend ranglari (ilova bilan bir xil).
NAVY = (14, 44, 117)
BLUE = (13, 91, 255)
GREEN = (34, 197, 94)
INK = (17, 24, 39)
MUTED = (100, 116, 139)
BG_TOP = (246, 248, 252)
BG_BOTTOM = (231, 237, 248)

_font_cache = {}


def font(weight, size):
    key = (weight, int(size))
    if key not in _font_cache:
        name = {
            400: "Inter-Regular.ttf",
            500: "Inter-Medium.ttf",
            600: "Inter-SemiBold.ttf",
            700: "Inter-Bold.ttf",
            800: "Inter-ExtraBold.ttf",
        }[weight]
        _font_cache[key] = ImageFont.truetype(os.path.join(FONTS, name), int(size))
    return _font_cache[key]


def ease(t):
    t = max(0.0, min(1.0, t))
    return 4 * t * t * t if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


def ease_out(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def pil_to_bgra(img):
    arr = np.asarray(img.convert("RGBA"))
    return cv2.cvtColor(arr, cv2.COLOR_RGBA2BGRA)


def blend(dst, src_bgra, x, y, opacity=1.0):
    """BGRA tasvirni BGR kadrga (x, y) nuqtadan alfa bilan qo'yadi (chegaradan chiqsa kesiladi)."""
    x, y = int(round(x)), int(round(y))
    h, w = src_bgra.shape[:2]
    H, W = dst.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(W, x + w), min(H, y + h)
    if x0 >= x1 or y0 >= y1 or opacity <= 0.003:
        return
    s = src_bgra[y0 - y : y1 - y, x0 - x : x1 - x]
    a = s[:, :, 3].astype(np.float32) * (opacity / 255.0)
    d = dst[y0:y1, x0:x1]
    dst[y0:y1, x0:x1] = cv2.blendLinear(np.ascontiguousarray(s[:, :, :3]), np.ascontiguousarray(d), a, 1.0 - a)


def paste_masked(dst, src_bgr, x, y, mask):
    """BGR tasvirni yumshoq niqob (float32 0..1) bilan qo'yadi."""
    h, w = src_bgr.shape[:2]
    d = dst[y : y + h, x : x + w]
    dst[y : y + h, x : x + w] = cv2.blendLinear(src_bgr, np.ascontiguousarray(d), mask, 1.0 - mask)


def rounded_mask(w, h, r):
    """Yumaloq burchakli niqob (antialias) — float32 0..1."""
    w, h = int(w), int(h)
    ss = 3
    img = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(img).rounded_rectangle([0, 0, w * ss - 1, h * ss - 1], radius=int(r * ss), fill=255)
    img = img.resize((w, h), Image.LANCZOS)
    return np.asarray(img).astype(np.float32) / 255.0


def wrap(text, fnt, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if fnt.getlength(test) <= max_w or not cur:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def make_background(W, H):
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
    top = np.array(BG_TOP[::-1], np.float32)
    bot = np.array(BG_BOTTOM[::-1], np.float32)
    t = np.clip(0.65 * y + 0.35 * x, 0, 1)[:, :, None]
    bg = top * (1 - t) + bot * t
    # Yumshoq ko'k "dog'lar" — chuqurlik hissi.
    for cx, cy, r, strength in ((0.12, 0.15, 0.55, 0.10), (0.92, 0.88, 0.6, 0.12), (0.8, 0.1, 0.35, 0.06)):
        d = np.sqrt(((x - cx) * W / H) ** 2 + (y - cy) ** 2)
        g = np.clip(1 - d / r, 0, 1) ** 2 * strength
        bg = bg * (1 - g[:, :, None]) + np.array(BLUE[::-1], np.float32) * g[:, :, None]
    return bg.astype(np.uint8)


def soft_shadow(w, h, r, blur, alpha=110, dy=0):
    """Yumaloq to'rtburchak soyasi (BGRA), atrofida `blur*3` zaxira bilan."""
    pad = int(blur * 3)
    img = Image.new("L", (int(w) + 2 * pad, int(h) + 2 * pad), 0)
    ImageDraw.Draw(img).rounded_rectangle([pad, pad + dy, pad + int(w), pad + int(h) + dy], radius=int(r), fill=alpha)
    img = img.filter(ImageFilter.GaussianBlur(blur))
    out = np.zeros((img.size[1], img.size[0], 4), np.uint8)
    out[:, :, :3] = (48, 30, 18)
    out[:, :, 3] = np.asarray(img)
    return out, pad


# ---------------------------------------------------------------------------
# Matnli qatlamlar
# ---------------------------------------------------------------------------


def caption_image(text, max_w, size):
    f = font(600, size)
    lines = wrap(text, f, max_w - 64)
    lh = int(size * 1.32)
    w = int(max(f.getlength(l) for l in lines)) + 64
    h = lh * len(lines) + int(size * 0.8)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=int(size * 0.45), fill=(15, 23, 42, 218))
    for i, line in enumerate(lines):
        d.text((w // 2, int(size * 0.4) + i * lh + lh // 2), line, font=f, fill=(255, 255, 255), anchor="mm")
    return pil_to_bgra(img)


def chip_image(text, size):
    f = font(700, size)
    w = int(f.getlength(text)) + int(size * 1.7)
    h = int(size * 2.0)
    img = Image.new("RGBA", (w + 16, h + 16), (0, 0, 0, 0))
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([8, 11, 8 + w - 1, 11 + h - 1], radius=h // 2, fill=(30, 41, 59, 40))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(4)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([8, 8, 8 + w - 1, 8 + h - 1], radius=h // 2, fill=(255, 255, 255, 245))
    d.ellipse([8 + int(size * 0.6), 8 + h // 2 - int(size * 0.22), 8 + int(size * 0.6) + int(size * 0.44), 8 + h // 2 + int(size * 0.22)], fill=BLUE + (255,))
    d.text((8 + int(size * 1.25), 8 + h // 2), text, font=f, fill=NAVY + (255,), anchor="lm")
    return pil_to_bgra(img)


def step_banner(index, total, text, size, max_w):
    """Joriy qadam: "2/3 · Login va parolni kiriting" (tik telefon va kompyuter sahnalari)."""
    f = font(600, size)
    fn = font(800, int(size * 0.8))
    lines = wrap(text, f, max_w - size * 4)
    lh = int(size * 1.3)
    w = int(max(f.getlength(l) for l in lines)) + int(size * 3.6)
    h = max(int(size * 2.1), lh * len(lines) + int(size * 0.8))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=int(size * 0.9), fill=(255, 255, 255, 245))
    r = int(size * 0.72)
    cx, cy = int(size * 0.5) + r, h // 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BLUE + (255,))
    d.text((cx, cy), str(index + 1), font=fn, fill=(255, 255, 255, 255), anchor="mm")
    ty = h // 2 - (len(lines) * lh) // 2
    for i, line in enumerate(lines):
        d.text((cx + r + int(size * 0.55), ty + i * lh + lh // 2), line, font=f, fill=INK + (255,), anchor="lm")
    return pil_to_bgra(img)


def panel_image(title, steps, active, width, kicker=""):
    """O'ng tomondagi qadamlar paneli (landshaft telefon sahnalari)."""
    ft = font(800, 46)
    fk = font(700, 20)
    fs = font(600, 27)
    fn = font(700, 22)
    title_lines = wrap(title, ft, width)
    h = len(title_lines) * 58 + 40 + len(steps) * 96 + 120
    img = Image.new("RGBA", (int(width) + 20, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x0 = 18
    y = 0
    if kicker:
        d.text((x0, y), kicker.upper(), font=fk, fill=BLUE + (255,))
        y += 36
    for line in title_lines:
        d.text((x0, y), line, font=ft, fill=INK + (255,))
        y += 58
    y += 28
    for i, step in enumerate(steps):
        on = i == active
        done = active is not None and i < active
        r = 21
        cx, cy = x0 + r, y + r + 2
        lines = wrap(step, fs, width - 2 * r - 30)[:2]
        row_h = max(2 * r + 4, len(lines) * 34)
        if on:
            d.rounded_rectangle([0, y - 14, int(width), y + row_h + 14], radius=18, fill=(255, 255, 255, 240))
        fill = BLUE if on else (GREEN if done else (203, 213, 225))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill + (255,))
        if done:
            d.line([(cx - 9, cy + 1), (cx - 2, cy + 8), (cx + 10, cy - 7)], fill=(255, 255, 255, 255), width=4, joint="curve")
        else:
            d.text((cx, cy), str(i + 1), font=fn, fill=(255, 255, 255, 255), anchor="mm")
        ty = y + row_h // 2 - len(lines) * 17 + 2
        for j, line in enumerate(lines):
            d.text((x0 + 2 * r + 22, ty + j * 34), line, font=fs, fill=(INK if on else MUTED) + (255,))
        y += row_h + 42
    return pil_to_bgra(img.crop((0, 0, img.size[0], max(y, 1))))


def cursor_image(height):
    """Sichqoncha ko'rsatkichi (BGRA), balandligi ~`height` px."""
    s = height / 23.0
    pts = [(0, 0), (0, 17), (4.5, 13), (7.6, 20), (10.4, 18.8), (7.4, 12.2), (13, 12.2)]
    pad = max(4, int(s * 2))
    pts = [(x * s + pad, y * s + pad) for x, y in pts]
    w, h = int(16 * s + 2 * pad), int(23 * s + 2 * pad)
    ss = 3
    big = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    sh = Image.new("RGBA", big.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).polygon([((x + s * 0.6) * ss, (y + s * 1.1) * ss) for x, y in pts], fill=(0, 0, 0, 80))
    big = Image.alpha_composite(big, sh.filter(ImageFilter.GaussianBlur(s * ss * 0.9)))
    d = ImageDraw.Draw(big)
    d.polygon([(x * ss, y * ss) for x, y in pts], fill=(255, 255, 255, 255))
    # Ichki qora qism (oq hoshiya qoladi).
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    k = 1 - 1.5 / (13 * 1.0)
    inner = [((cx + (x - cx) * k) * ss, (cy + (y - cy) * k) * ss) for x, y in pts]
    d.polygon(inner, fill=(17, 24, 39, 255))
    img = big.resize((w, h), Image.LANCZOS)
    return pil_to_bgra(img), pad


def ring(canvas, x, y, radius, color, alpha, thickness):
    if alpha <= 0.01 or radius <= 0:
        return
    pad = int(radius + thickness + 4)
    size = 2 * pad + 1
    layer = np.zeros((size, size, 4), np.uint8)
    cv2.circle(layer, (pad, pad), int(radius), (color[2], color[1], color[0], 255), max(1, int(thickness)), cv2.LINE_AA)
    blend(canvas, layer, x - pad, y - pad, alpha)


def disc(canvas, x, y, radius, color, alpha):
    if alpha <= 0.01 or radius <= 0:
        return
    pad = int(radius + 3)
    size = 2 * pad + 1
    layer = np.zeros((size, size, 4), np.uint8)
    cv2.circle(layer, (pad, pad), int(radius), (color[2], color[1], color[0], 255), -1, cv2.LINE_AA)
    blend(canvas, layer, x - pad, y - pad, alpha)


def outline_image(w, h, r, thickness):
    """Ajratish ramkasi (yorqin hoshiya + yumshoq nur) — BGRA."""
    pad = int(thickness * 4 + 8)
    img = Image.new("RGBA", (int(w) + 2 * pad, int(h) + 2 * pad), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([pad, pad, pad + int(w), pad + int(h)], radius=int(r), outline=BLUE + (255,), width=int(thickness))
    glow = img.filter(ImageFilter.GaussianBlur(thickness * 1.6))
    out = Image.alpha_composite(glow, img)
    # Ichini juda yengil bo'yash.
    fill = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(fill).rounded_rectangle([pad, pad, pad + int(w), pad + int(h)], radius=int(r), fill=BLUE + (22,))
    out = Image.alpha_composite(fill, out)
    return pil_to_bgra(out), pad


# ---------------------------------------------------------------------------
# Kadr manbai (screencast)
# ---------------------------------------------------------------------------


class Capture:
    def __init__(self, directory, frames):
        self.dir = directory
        self.frames = frames  # [{t (ms), file}]
        self.times = [f["t"] for f in frames]
        self._idx = -1
        self._img = None

    def index_at(self, ms):
        if not self.frames:
            return -1
        lo, hi = 0, len(self.times) - 1
        if ms <= self.times[0]:
            return 0
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if self.times[mid] <= ms:
                lo = mid
            else:
                hi = mid - 1
        return lo

    def image(self, i):
        if i < 0:
            return None
        if i != self._idx:
            self._img = cv2.imread(os.path.join(self.dir, self.frames[i]["file"]), cv2.IMREAD_COLOR)
            self._idx = i
        return self._img


# ---------------------------------------------------------------------------
# Kamera
# ---------------------------------------------------------------------------


class Camera:
    """
    Kalit nuqtalar: (vaqt s, markaz x, markaz y, zoom) — kompozitsiya
    koordinatalarida. Oraliq — silliq (ease in-out) o'tish.
    """

    def __init__(self, keys, transition=0.8):
        self.keys = sorted(keys, key=lambda k: k[0])
        self.transition = transition

    def at(self, t):
        prev = self.keys[0]
        for k in self.keys[1:]:
            if k[0] > t:
                start = k[0] - self.transition
                if t <= start:
                    return prev[1:]
                f = ease((t - start) / self.transition)
                return tuple(prev[i] + (k[i] - prev[i]) * f for i in (1, 2, 3))
            prev = k
        return prev[1:]


def camera_keys(events, to_comp, anchor, zoom_in, clamp, hold=2.4, t_offset=0.0):
    """Bosish/yozish/ajratish hodisalaridan kamera kalitlari: yaqinlashish va qaytish."""
    home = (anchor[0], anchor[1], 1.0)
    keys = [(0.0,) + home]
    last_t = -10.0
    cur = home
    locked_until = -1.0
    for e in events:
        typ = e["type"]
        if typ not in ("click", "type", "highlight", "camera"):
            continue
        t = e["t"] / 1000.0 - t_offset
        if typ == "camera":
            z = float(e.get("zoom", 1.0))
            if z <= 1.0 or e.get("x") is None:
                c = (anchor[0], anchor[1], 1.0) if z <= 1.0 else (cur[0], cur[1], z)
            else:
                p = to_comp(e["x"], e["y"])
                c = clamp(p[0], p[1], z) + (z,)
            keys.append((t,) + c)
            cur = c
            locked_until = t + 3600 if e.get("lock") else t + 1.0
            last_t = t
            continue
        if t < locked_until:
            continue
        if typ == "highlight":
            r = e["rect"]
            x, y = r["x"] + r["w"] / 2, r["y"] + r["h"] / 2
        else:
            x, y = e.get("x"), e.get("y")
            if x is None:
                continue
        p = to_comp(x, y)
        c = clamp(p[0], p[1], zoom_in) + (zoom_in,)
        if t - last_t > hold + 0.8:
            if cur[2] > 1.0:
                keys.append((last_t + hold,) + home)
            keys.append((max(0.0, t - 0.5),) + c)
        elif math.hypot(c[0] - cur[0], c[1] - cur[1]) > 60 or abs(c[2] - cur[2]) > 0.01:
            keys.append((max(0.0, t - 0.45),) + c)
        cur = c
        last_t = t
    if cur[2] > 1.0 and locked_until < 3000:
        keys.append((last_t + hold,) + home)
    cleaned = []
    for k in sorted(keys, key=lambda k: k[0]):
        if cleaned and k[0] - cleaned[-1][0] < 0.5:
            cleaned[-1] = (cleaned[-1][0],) + k[1:]
        else:
            cleaned.append(k)
    return cleaned


def axis_clamp(c, z, a, size, box):
    """Bir o'q bo'yicha: ko'rinish kanvasdan chiqmasin, iloji bo'lsa `box` ichida qolsin."""
    lo, hi = a / z, (size - a) / z  # ko'rinish: [c - lo, c + hi]
    if box is not None:
        b0, b1 = box
        if b1 - b0 >= lo + hi:
            c = min(max(c, b0 + lo), b1 - hi)
        else:
            c = a
    return min(max(c, lo), size - hi)


# ---------------------------------------------------------------------------
# Sahnalar
# ---------------------------------------------------------------------------

VIEW_W, VIEW_H = 390, 844  # ilova ko'rinadigan qism (CSS px)
STATUS_H, BOTTOM_H = 30, 18  # holat qatori va pastki chiziq
SCREEN_W, SCREEN_H = VIEW_W, STATUS_H + VIEW_H + BOTTOM_H
BEZEL = 13
OUTER_W, OUTER_H = SCREEN_W + 2 * BEZEL, SCREEN_H + 2 * BEZEL


class CaptureScene:
    """Umumiy: kanvas, kamera, ustki qatlamlar, kesh."""

    def finish_init(self, sc, W, H, anchor, zoom_in, hold):
        self.sc = sc
        self.W, self.H = W, H
        self.anchor = anchor
        self.capture = Capture(sc["captureDir"], sc["frames"])
        self.events = sc.get("events", [])
        self.offset = sc.get("captureStart", 0)
        self.camera = Camera(camera_keys(self.events, self.to_comp, anchor, zoom_in, self.clamp, hold=hold, t_offset=self.offset / 1000.0))
        self.clicks = [e for e in self.events if e["type"] == "click"]
        self.highlights = [e for e in self.events if e["type"] == "highlight"]
        self._content_key = None
        self._content = None
        self._out_key = None
        self._out = None
        self._outlines = {}

    def content(self, ms):
        idx = self.capture.index_at(ms)
        if idx != self._content_key:
            self._content = self.build_content(self.capture.image(idx))
            self._content_key = idx
        return idx, self._content

    def camera_state(self, t):
        cx, cy, z = self.camera.at(t)
        cx, cy = self.clamp(cx, cy, z)
        return cx, cy, z

    def transform(self, canvas, cam):
        cx, cy, z = cam
        ax, ay = self.anchor
        R = self.R
        if abs(z - 1) < 1e-4 and abs(cx - ax) < 0.05 and abs(cy - ay) < 0.05:
            return cv2.resize(canvas, (self.W, self.H), interpolation=cv2.INTER_AREA)
        s = z / R
        M = np.float32([[s, 0, ax - cx * z], [0, s, ay - cy * z]])
        return cv2.warpAffine(canvas, M, (self.W, self.H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def outline(self, i, rect, s_css):
        if i not in self._outlines:
            th = max(3, int(round(2.2 * s_css)))
            self._outlines[i] = outline_image((rect["w"] + 10) * s_css, (rect["h"] + 10) * s_css, 12 * s_css, th)
        return self._outlines[i]

    def draw_marks(self, canvas, ms, s_css, ripple_style):
        """Ajratish ramkalari va bosish izlari (kanvas koordinatalarida)."""
        active = False
        for i, e in enumerate(self.highlights):
            dt = ms - e["t"]
            if 0 <= dt <= 2300:
                active = True
                a = min(1.0, dt / 220) * min(1.0, (2300 - dt) / 450)
                r = e["rect"]
                img, pad = self.outline(i, r, s_css)
                x, y = self.to_canvas(r["x"] - 5, r["y"] - 5)
                blend(canvas, img, x - pad, y - pad, a)
        for e in self.clicks:
            dt = ms - e["t"]
            if -160 <= dt <= 650:
                active = True
                x, y = self.to_canvas(e["x"], e["y"])
                if ripple_style == "touch":
                    if dt < 0:
                        a = (dt + 160) / 160
                        disc(canvas, x, y, 20 * s_css, (255, 255, 255), 0.6 * a)
                        ring(canvas, x, y, 20 * s_css, (30, 41, 59), 0.35 * a, 1.5 * s_css)
                    else:
                        k = dt / 650
                        disc(canvas, x, y, 20 * s_css * (1 - 0.25 * k), (255, 255, 255), 0.6 * (1 - k))
                        ring(canvas, x, y, 20 * s_css + 24 * s_css * ease_out(k), BLUE, 0.75 * (1 - k), 2.2 * s_css)
                elif dt >= 0:
                    k = dt / 650
                    disc(canvas, x, y, 9 * s_css, BLUE, 0.28 * (1 - k))
                    ring(canvas, x, y, 9 * s_css + 22 * s_css * ease_out(k), BLUE, 0.8 * (1 - k), 2.2 * s_css)
        return active


class PhoneScene(CaptureScene):
    def __init__(self, sc, W, H, layout):
        self.layout = layout
        if layout == "landscape":
            outer_h = 820
            pcx, pcy = W * 0.30, H * 0.455
            zoom_in = float(sc.get("zoom") or 1.6)
        else:
            # Tik formatda telefon kadrning ~72% ini egallaydi — yaqinlashish
            # shart emas (sahnada `zoom` berilsa — yoqiladi).
            outer_h = 1380
            pcx, pcy = W * 0.5, H * 0.46
            zoom_in = float(sc.get("zoom") or 1.0)
        self.R = R = max(1.0, zoom_in)
        self.k = k = outer_h / OUTER_H  # kompozitsiya px / CSS px
        s = k * R  # kanvas px / CSS px
        self.pc = (pcx, pcy)
        self.box_y = (pcy - outer_h / 2, pcy + outer_h / 2)
        cw, ch = int(round(W * R)), int(round(H * R))
        base = make_background(cw, ch)
        ox, oy = pcx * R - OUTER_W * s / 2, pcy * R - OUTER_H * s / 2
        kind = sc.get("skin", "android")
        rad_screen = (46 if kind == "iphone" else 36) * s
        rad_outer = rad_screen + BEZEL * s
        # Soya.
        sh, pad = soft_shadow(OUTER_W * s, OUTER_H * s, rad_outer, 18 * s, alpha=95, dy=int(14 * s))
        blend(base, sh, ox - pad, oy - pad)
        # Korpus (yon tugmalar bilan).
        m = int(6 * s)
        bw, bh = int(OUTER_W * s), int(OUTER_H * s)
        body = Image.new("RGBA", (bw + 2 * m, bh + 2 * m), (0, 0, 0, 0))
        d = ImageDraw.Draw(body)
        btn = (44, 48, 58, 255)
        def side(x, y0, y1):
            d.rounded_rectangle([x, int(y0 * s) + m, x + int(4 * s), int(y1 * s) + m], radius=int(2 * s), fill=btn)
        if kind == "iphone":
            side(m - int(3 * s), 150, 185)
            side(m - int(3 * s), 200, 245)
            side(m + bw - int(1 * s), 210, 290)
        else:
            side(m + bw - int(1 * s), 170, 240)
            side(m + bw - int(1 * s), 270, 310)
        d.rounded_rectangle([m, m, m + bw - 1, m + bh - 1], radius=int(rad_outer), fill=(26, 29, 36, 255))
        d.rounded_rectangle([m + int(1.2 * s), m + int(1.2 * s), m + bw - 1 - int(1.2 * s), m + bh - 1 - int(1.2 * s)], radius=int(rad_outer - 1.2 * s), outline=(78, 84, 98, 255), width=max(1, int(0.8 * s)))
        blend(base, pil_to_bgra(body), ox - m, oy - m)
        # Ekran o'rni.
        self.sx, self.sy = int(round(ox + BEZEL * s)), int(round(oy + BEZEL * s))
        self.sw, self.sh = int(round(SCREEN_W * s)), int(round(SCREEN_H * s))
        self.st_h, self.bt_h = int(round(STATUS_H * s)), int(round(BOTTOM_H * s))
        self.vh = self.sh - self.st_h - self.bt_h
        self.mask = rounded_mask(self.sw, self.sh, rad_screen)
        self.status = self._status_bar(kind, sc.get("clock", "10:30"), s)
        self.bottom = self._bottom_bar(s)
        self.base = base
        self.s_css = self.sw / VIEW_W
        # Ustki qatlamlar (kamera ta'sir qilmaydi).
        self.chip = chip_image(sc["chip"], 24 if layout == "landscape" else 30) if sc.get("chip") else None
        self.steps = sc.get("steps")
        self.step_times = sc.get("stepTimes", [])
        self._panels = {}
        self.finish_init(sc, W, H, (pcx, pcy), zoom_in, hold=2.4)

    def to_canvas(self, x, y):
        return (self.sx + x * self.sw / VIEW_W, self.sy + self.st_h + y * self.vh / VIEW_H)

    def to_comp(self, x, y):
        cx, cy = self.to_canvas(x, y)
        return cx / self.R, cy / self.R

    def clamp(self, cx, cy, z):
        return (self.anchor[0], axis_clamp(cy, z, self.anchor[1], self.H, self.box_y))

    def _status_bar(self, kind, clock, s):
        img = Image.new("RGB", (self.sw, self.st_h), (243, 245, 249))
        d = ImageDraw.Draw(img)
        f = font(600, 14 * s)
        mid = self.st_h / 2
        d.text((int(26 * s), mid), clock, font=f, fill=INK, anchor="lm")
        x = int((SCREEN_W - 24) * s)
        bw, bh = int(23 * s), int(11 * s)
        y = int(mid)
        d.rounded_rectangle([x - bw, y - bh // 2, x, y + bh // 2], radius=int(3 * s), outline=INK, width=max(1, int(1.3 * s)))
        d.rounded_rectangle([x - bw + int(2.2 * s), y - bh // 2 + int(2.2 * s), x - int(6 * s), y + bh // 2 - int(2.2 * s)], radius=int(1.2 * s), fill=INK)
        d.rectangle([x + int(1 * s), y - int(2.5 * s), x + int(2.4 * s), y + int(2.5 * s)], fill=INK)
        sx = x - bw - int(8 * s)
        for i in range(4):
            hh = int((3.5 + i * 2.4) * s)
            xx = sx - (3 - i) * int(4.5 * s)
            d.rounded_rectangle([xx - int(3 * s), y + int(5 * s) - hh, xx, y + int(5 * s)], radius=int(0.8 * s), fill=INK)
        cx = self.sw // 2
        if kind == "iphone":
            d.rounded_rectangle([cx - int(45 * s), int(4 * s), cx + int(45 * s), int(26 * s)], radius=int(11 * s), fill=(6, 6, 8))
        else:
            r = int(5 * s)
            d.ellipse([cx - r, y - r, cx + r, y + r], fill=(6, 6, 8))
        return cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)

    def _bottom_bar(self, s):
        img = Image.new("RGB", (self.sw, self.bt_h), (255, 255, 255))
        d = ImageDraw.Draw(img)
        cx, cy = self.sw // 2, self.bt_h // 2
        d.rounded_rectangle([cx - int(58 * s), cy - int(2.2 * s), cx + int(58 * s), cy + int(2.2 * s)], radius=int(2.2 * s), fill=(20, 20, 24))
        return cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)

    def build_content(self, cap):
        canvas = self.base.copy()
        screen = np.empty((self.sh, self.sw, 3), np.uint8)
        screen[: self.st_h] = self.status
        if cap is not None:
            interp = cv2.INTER_AREA if cap.shape[0] > self.vh else cv2.INTER_CUBIC
            screen[self.st_h : self.st_h + self.vh] = cv2.resize(cap, (self.sw, self.vh), interpolation=interp)
        else:
            screen[self.st_h : self.st_h + self.vh] = 255
        screen[self.st_h + self.vh :] = self.bottom
        paste_masked(canvas, screen, self.sx, self.sy, self.mask)
        return canvas

    def active_step(self, t):
        active = None
        for st, idx in self.step_times:
            if t >= st:
                active = idx
        return active

    def panel(self, active):
        if active not in self._panels:
            sc = self.sc
            if self.layout == "landscape":
                self._panels[active] = panel_image(sc.get("title", ""), self.steps, active, int(self.W * 0.38), sc.get("kicker", ""))
            else:
                self._panels[active] = step_banner(active, len(self.steps), self.steps[active], 34, self.W * 0.9) if active is not None else None
        return self._panels[active]

    def render(self, t):
        ms = t * 1000.0 + self.offset
        idx, content = self.content(ms)
        cam = self.camera_state(t)
        canvas = content
        marks = any(-160 <= ms - e["t"] <= 650 for e in self.clicks) or any(0 <= ms - e["t"] <= 2300 for e in self.highlights)
        if marks:
            canvas = content.copy()
            self.draw_marks(canvas, ms, self.s_css, "touch")
        active = self.active_step(t) if self.steps else None
        chip_a = ease_out(t / 0.5) if self.chip is not None else 1.0
        key = None if marks else (idx, tuple(round(v, 2) for v in cam), active, round(chip_a, 2))
        if key is not None and key == self._out_key:
            return self._out, key
        out = self.transform(canvas, cam)
        W, H = self.W, self.H
        if self.chip is not None:
            if self.layout == "landscape":
                blend(out, self.chip, 32, 24, chip_a)
            else:
                blend(out, self.chip, (W - self.chip.shape[1]) // 2, 36, chip_a)
        if self.steps:
            p = self.panel(active)
            if p is not None:
                if self.layout == "landscape":
                    blend(out, p, int(W * 0.53), int(self.pc[1] - p.shape[0] / 2))
                else:
                    blend(out, p, (W - p.shape[1]) // 2, 118)
        self._out_key, self._out = key, out
        return out, key


class DesktopScene(CaptureScene):
    def __init__(self, sc, W, H):
        vp = sc.get("viewport") or {"width": 1440, "height": 810}
        self.vw, self.vh = vp["width"], vp["height"]
        zoom_in = float(sc.get("zoom") or 1.55)
        self.R = R = max(1.0, zoom_in)
        bar = 46
        avail_w, avail_h = W * 0.9, H * 0.78 - bar
        self.k = k = min(avail_w / self.vw, avail_h / self.vh)
        win_w, win_h = self.vw * k, self.vh * k + bar
        wx, wy = (W - win_w) / 2, 84
        self.win = (wx, wy, win_w, win_h)
        self.bar = bar
        cw, ch = int(round(W * R)), int(round(H * R))
        base = make_background(cw, ch)
        sh, pad = soft_shadow(win_w * R, win_h * R, 16 * R, 22 * R, alpha=80, dy=int(12 * R))
        blend(base, sh, wx * R - pad, wy * R - pad)
        self.wx, self.wy = int(round(wx * R)), int(round(wy * R))
        self.ww, self.wh = int(round(win_w * R)), int(round(win_h * R))
        self.bh = int(round(bar * R))
        mask = rounded_mask(self.ww, self.wh, 16 * R)
        chrome = self._chrome(self.ww, self.bh, R, sc.get("url", "cscrm.uz/kabinet"))
        paste_masked(base, chrome, self.wx, self.wy, np.ascontiguousarray(mask[: self.bh]))
        self.mask = np.ascontiguousarray(mask[self.bh :])
        self.base = base
        self.s_css = (self.ww) / self.vw
        cur_h = int(30 * R)
        self.cursor, self.cursor_pad = cursor_image(cur_h)
        self.cursor_small, _ = cursor_image(int(cur_h * 0.86))
        self.moves = [e for e in sc.get("events", []) if e["type"] == "move"]
        self.chip = chip_image(sc["chip"], 24) if sc.get("chip") else None
        self.steps = sc.get("steps")
        self.step_times = sc.get("stepTimes", [])
        self._banners = {}
        self.finish_init(sc, W, H, (W / 2, wy + win_h / 2), zoom_in, hold=2.8)

    def to_canvas(self, x, y):
        return (self.wx + x * self.ww / self.vw, self.wy + self.bh + y * (self.wh - self.bh) / self.vh)

    def to_comp(self, x, y):
        cx, cy = self.to_canvas(x, y)
        return cx / self.R, cy / self.R

    def clamp(self, cx, cy, z):
        wx, wy, ww, wh = self.win
        return (axis_clamp(cx, z, self.anchor[0], self.W, (wx, wx + ww)), axis_clamp(cy, z, self.anchor[1], self.H, (wy, wy + wh)))

    def _chrome(self, w, h, R, url):
        img = Image.new("RGB", (w, h), (236, 239, 244))
        d = ImageDraw.Draw(img)
        for i, c in enumerate(((255, 95, 87), (254, 188, 46), (40, 200, 64))):
            d.ellipse([int(R * (18 + i * 22)), int(R * 17), int(R * (30 + i * 22)), int(R * 29)], fill=c)
        pw = int(R * 520)
        px = (w - pw) // 2
        d.rounded_rectangle([px, int(R * 9), px + pw, int(R * 37)], radius=int(R * 14), fill=(255, 255, 255))
        f = font(500, R * 15)
        d.text((w // 2, int(R * 23)), url, font=f, fill=(71, 85, 105), anchor="mm")
        lx = w // 2 - int(f.getlength(url) / 2) - int(R * 18)
        d.rounded_rectangle([lx, int(R * 21), lx + int(R * 10), int(R * 30)], radius=int(R * 2), fill=(100, 116, 139))
        d.arc([lx + int(R * 1.5), int(R * 15), lx + int(R * 8.5), int(R * 25)], 180, 360, fill=(100, 116, 139), width=max(1, int(R * 2)))
        d.line([(0, h - 1), (w, h - 1)], fill=(215, 220, 228), width=max(1, int(R)))
        return cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)

    def build_content(self, cap):
        canvas = self.base.copy()
        cw, chh = self.ww, self.wh - self.bh
        if cap is not None:
            interp = cv2.INTER_AREA if cap.shape[1] > cw else cv2.INTER_CUBIC
            img = cv2.resize(cap, (cw, chh), interpolation=interp)
        else:
            img = np.full((chh, cw, 3), 255, np.uint8)
        paste_masked(canvas, img, self.wx, self.wy + self.bh, self.mask)
        return canvas

    def mouse_at(self, ms):
        pos = (self.vw * 0.62, self.vh * 0.72)
        moving = False
        for e in self.moves:
            if e["t"] > ms:
                break
            dur = max(1, e.get("duration", 1))
            k = (ms - e["t"]) / dur
            if k >= 1:
                pos = (e["to"]["x"], e["to"]["y"])
            else:
                moving = True
                f = ease(k)
                pos = (e["from"]["x"] + (e["to"]["x"] - e["from"]["x"]) * f, e["from"]["y"] + (e["to"]["y"] - e["from"]["y"]) * f)
        return pos, moving

    def render(self, t):
        ms = t * 1000.0 + self.offset
        idx, content = self.content(ms)
        cam = self.camera_state(t)
        canvas = content.copy()
        marks = self.draw_marks(canvas, ms, self.s_css, "mouse")
        (mx, my), moving = self.mouse_at(ms)
        x, y = self.to_canvas(mx, my)
        pressed = any(0 <= ms - e["t"] <= 150 for e in self.clicks)
        cur = self.cursor_small if pressed else self.cursor
        blend(canvas, cur, x - self.cursor_pad, y - self.cursor_pad)
        active = None
        if self.steps:
            for st, i in self.step_times:
                if t >= st:
                    active = i
        chip_a = ease_out(t / 0.5) if self.chip is not None else 1.0
        # Yaqinlashganda yorliq brauzer ramkasi ustiga tushadi — yashiriladi.
        chip_a *= max(0.0, min(1.0, (1.08 - cam[2]) / 0.08))
        key = None if (marks or moving or pressed) else (idx, tuple(round(v, 2) for v in cam), round(mx, 1), round(my, 1), active, round(chip_a, 2))
        if key is not None and key == self._out_key:
            return self._out, key
        out = self.transform(canvas, cam)
        if self.chip is not None:
            blend(out, self.chip, 32, 18, chip_a)
        if active is not None:
            if active not in self._banners:
                self._banners[active] = step_banner(active, len(self.steps), self.steps[active], 26, self.W * 0.5)
            b = self._banners[active]
            blend(out, b, (self.W - b.shape[1]) // 2, 16)
        self._out_key, self._out = key, out
        return out, key


class CardScene:
    """Kirish, yakuniy va "qadamlar" kadrlari — qatlamlar oldindan chiziladi."""

    def __init__(self, sc, W, H, bg):
        self.sc = sc
        self.W, self.H = W, H
        self.bg = bg
        self.dur = sc["end"] - sc["start"]
        self.kind = sc["card"]
        land = W > H
        self.layers = []  # (bgra, x, y, appear_at, lift)
        if self.kind in ("intro", "outro"):
            size = int(min(W, H) * (0.2 if land else 0.24))
            logo = pil_to_bgra(Image.open(LOGO).convert("RGBA").resize((size, size), Image.LANCZOS))
            sh, pad = soft_shadow(size, size, size * 0.22, size * 0.08, alpha=70, dy=int(size * 0.05))
            cy = int(H * (0.34 if land else 0.33))
            self.layers.append((sh, W // 2 - size // 2 - pad, cy - size // 2 - pad, 0.0, 30))
            self.layers.append((logo, W // 2 - size // 2, cy - size // 2, 0.0, 30))
            ft = font(800, 64 if land else 70)
            fs = font(500, 32 if land else 38)
            img = Image.new("RGBA", (W, int(H * 0.45)), (0, 0, 0, 0))
            d = ImageDraw.Draw(img)
            y = 0
            for line in wrap(sc.get("title", ""), ft, W * 0.8):
                d.text((W // 2, y), line, font=ft, fill=INK + (255,), anchor="mt")
                y += int(ft.size * 1.2)
            y += 20
            for line in wrap(sc.get("subtitle", ""), fs, W * 0.8):
                d.text((W // 2, y), line, font=fs, fill=MUTED + (255,), anchor="mt")
                y += int(fs.size * 1.35)
            self.layers.append((pil_to_bgra(img.crop((0, 0, W, max(1, y + 10)))), 0, cy + size // 2 + 48, 0.25, 24))
            if sc.get("links"):
                fl = font(600, 30 if land else 34)
                img = Image.new("RGBA", (W, 70), (0, 0, 0, 0))
                ImageDraw.Draw(img).text((W // 2, 35), "     ·     ".join(sc["links"]), font=fl, fill=BLUE + (255,), anchor="mm")
                self.layers.append((pil_to_bgra(img), 0, int(H * (0.8 if land else 0.78)), 0.6, 16))
        elif self.kind == "steps":
            ft = font(800, 54 if land else 60)
            fs = font(600, 34 if land else 38)
            fn = font(800, 30)
            x0 = int(W * 0.14) if land else 80
            img = Image.new("RGBA", (W, 300), (0, 0, 0, 0))
            d = ImageDraw.Draw(img)
            y = 0
            for line in wrap(sc.get("title", ""), ft, W - 2 * x0):
                d.text((x0, y), line, font=ft, fill=INK + (255,))
                y += int(ft.size * 1.22)
            title_h = y
            times = sc.get("itemTimes", [])
            row_w = W - 2 * x0
            items = sc.get("items", [])
            heights = [104 if len(wrap(it, fs, row_w - 150)[:2]) == 1 else 150 for it in items]
            block_h = title_h + 44 + sum(h + 18 for h in heights)
            # Landshaftda — yuqoriroq; tikda — markazda (pastda subtitr joyi qoladi).
            y0 = int(H * 0.16) if land else max(int(H * 0.12), int((H - block_h) / 2 - H * 0.06))
            self.layers.append((pil_to_bgra(img.crop((0, 0, W, max(1, title_h + 10)))), 0, y0, 0.0, 20))
            y = y0 + title_h + 44
            for i, item in enumerate(items):
                lines = wrap(item, fs, row_w - 150)[:2]
                rh = heights[i]
                row = Image.new("RGBA", (row_w + 24, rh + 24), (0, 0, 0, 0))
                shl = Image.new("RGBA", row.size, (0, 0, 0, 0))
                ImageDraw.Draw(shl).rounded_rectangle([12, 16, 12 + row_w - 1, 16 + rh - 1], radius=22, fill=(30, 41, 59, 30))
                row = Image.alpha_composite(row, shl.filter(ImageFilter.GaussianBlur(6)))
                rd = ImageDraw.Draw(row)
                rd.rounded_rectangle([12, 12, 12 + row_w - 1, 12 + rh - 1], radius=22, fill=(255, 255, 255, 245))
                rd.ellipse([36, 12 + rh // 2 - 30, 96, 12 + rh // 2 + 30], fill=BLUE + (255,))
                rd.text((66, 12 + rh // 2), str(i + 1), font=fn, fill=(255, 255, 255, 255), anchor="mm")
                for j, line in enumerate(lines):
                    rd.text((124, 12 + rh // 2 + (j - (len(lines) - 1) / 2) * 44), line, font=fs, fill=INK + (255,), anchor="lm")
                at = times[i] if i < len(times) else 0.3 + i * 0.6
                self.layers.append((pil_to_bgra(row), x0 - 12, y - 12, at, 20))
                y += rh + 18
        self._key = None
        self._frame = None

    def render(self, t):
        states = []
        for bgra, x, y, at, lift in self.layers:
            a = ease_out((t - at) / 0.55)
            states.append(round(a, 3))
        fade = 1.0
        if self.sc.get("fadeOut") and self.dur - t < 0.6:
            fade = max(0.0, (self.dur - t) / 0.6)
        key = (tuple(states), round(fade, 3))
        if key == self._key:
            return self._frame, key
        frame = self.bg.copy()
        for (bgra, x, y, at, lift), a in zip(self.layers, states):
            if a > 0:
                blend(frame, bgra, x, y + (1 - a) * lift, a)
        if fade < 1.0:
            frame = cv2.addWeighted(frame, fade, np.full_like(frame, 255), 1 - fade, 0)
        self._key, self._frame = key, frame
        return frame, key


# ---------------------------------------------------------------------------
# Asosiy
# ---------------------------------------------------------------------------


def main():
    timeline_path, out_path = sys.argv[1], sys.argv[2]
    with open(timeline_path, encoding="utf-8") as fh:
        tl = json.load(fh)
    W, H, fps = tl["width"], tl["height"], tl.get("fps", 30)
    layout = "landscape" if W > H else "portrait"
    bg = make_background(W, H)
    total = tl["duration"]
    n_frames = int(math.ceil(total * fps))
    only = os.environ.get("COMPOSE_ONLY")  # "12.5,30" — faqat shu oraliq (sinov uchun)
    t_from, t_to = 0.0, total
    if only:
        a, b = only.split(",")
        t_from, t_to = float(a), float(b)

    specs = tl["scenes"]
    built = {}

    def scene_obj(i):
        if i not in built:
            # Faqat yonma-yon sahnalar xotirada turadi.
            for k in list(built):
                if k < i - 1:
                    del built[k]
            sc = specs[i]
            if sc["type"] == "card":
                built[i] = CardScene(sc, W, H, bg)
            elif sc["device"] == "phone":
                built[i] = PhoneScene(sc, W, H, layout)
            else:
                built[i] = DesktopScene(sc, W, H)
        return built[i]

    cap_size = 38 if layout == "landscape" else 46
    cap_w = int(W * (0.78 if layout == "landscape" else 0.9))
    cap_margin = 34 if layout == "landscape" else 100
    # Subtitr standart holatda videoga CHIZILMAYDI (foydalanuvchi qarori, 2026-12-17):
    # u alohida .vtt va mp4 ichidagi yo'lak bo'lib, pleyerda o'chirib-yoqiladi.
    # "burnCaptions" faqat Telegram uchun nusxada (u yerda subtitr yo'lagi ko'rinmaydi).
    burn = bool(tl.get("burnCaptions"))
    captions = [(c["start"], c["end"], caption_image(c["text"], cap_w, cap_size)) for c in tl.get("captions", [])] if burn else []

    ffmpeg = tl["ffmpeg"]
    audio = tl.get("audioFile")
    use_audio = bool(audio) and not only
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-"]
    if use_audio:
        cmd += ["-i", audio]
    cmd += ["-c:v", "libx264", "-preset", tl.get("preset", "medium"), "-crf", str(tl.get("crf", 19)), "-pix_fmt", "yuv420p", "-r", str(fps)]
    if use_audio:
        cmd += ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-shortest"]
    else:
        cmd += ["-an"]
    cmd += ["-movflags", "+faststart", out_path]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    xfade = 0.4
    scene_i = 0
    prev_last = None  # oldingi sahnaning oxirgi kadri (subtitrsiz)
    last_scene_frame = None
    prev_key, prev_bytes = None, None
    t0 = time.time()
    first = int(t_from * fps)
    last = min(n_frames, int(math.ceil(t_to * fps)))
    cap_i = 0
    for i in range(first, last):
        t = i / fps
        while scene_i < len(specs) - 1 and t >= specs[scene_i]["end"]:
            scene_i += 1
            prev_last = last_scene_frame
        sc = specs[scene_i]
        obj = scene_obj(scene_i)
        lt = t - sc["start"]
        frame, skey = obj.render(lt)
        fading = prev_last is not None and lt < xfade and sc.get("transition", "fade") == "fade"
        # Subtitr.
        cap = None
        while cap_i < len(captions) and captions[cap_i][1] <= t:
            cap_i += 1
        if cap_i < len(captions) and captions[cap_i][0] <= t < captions[cap_i][1]:
            start, end, img = captions[cap_i]
            cap = (cap_i, round(max(0.0, min(1.0, (t - start) / 0.18, (end - t) / 0.18)), 2), img)
        key = None if (skey is None or fading) else (scene_i, skey, cap[:2] if cap else None)
        last_scene_frame = frame
        if key is not None and key == prev_key:
            proc.stdin.write(prev_bytes)
            continue
        out = frame.copy()
        if fading:
            k = ease(lt / xfade)
            out = cv2.addWeighted(out, k, prev_last, 1 - k, 0)
        if cap is not None:
            _, a, img = cap
            blend(out, img, (W - img.shape[1]) // 2, H - img.shape[0] - cap_margin, a)
        data = out.tobytes()
        proc.stdin.write(data)
        prev_key, prev_bytes = key, data
        if i % (fps * 10) == 0:
            el = time.time() - t0
            done = (i - first + 1) / max(1, last - first)
            print(f"kadr {i}/{last}  {el:.0f}s  ~{el / max(done, 1e-6) - el:.0f}s qoldi", flush=True)
    proc.stdin.close()
    proc.wait()
    if proc.returncode != 0:
        raise SystemExit(f"ffmpeg xatosi: {proc.returncode}")
    print(f"tayyor: {out_path}  ({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
