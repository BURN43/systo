#!/usr/bin/env python3
"""Draw the systo Compare app icon (1024x1024 PNG) with the Python stdlib only.

Usage: python3 packaging/macos/make-icon.py [out.png]
Default: packaging/macos/AppIcon.png. The .icns is generated at build time
from the PNG (sips + iconutil), never committed.
"""
import math
import os
import struct
import sys
import zlib

SIZE = 1024
SS = 2  # samples per axis for edges (2x2 supersampling)


def clamp01(v):
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def rounded_rect(px, py, inset, radius):
    # Signed distance to a rounded square filling the canvas minus `inset`.
    half = SIZE / 2.0 - inset
    qx = abs(px - SIZE / 2.0) - (half - radius)
    qy = abs(py - SIZE / 2.0) - (half - radius)
    ax, ay = max(qx, 0.0), max(qy, 0.0)
    return math.hypot(ax, ay) + min(max(qx, qy), 0.0) - radius


def mark(px, py):
    # An open ring: a calm lowercase "c". Signed distance, negative inside.
    cx = cy = SIZE / 2.0
    ring = 250.0
    half_t = 48.0
    gap = 0.62  # half angle of the opening on the right
    dx, dy = px - cx, py - cy
    ang = math.atan2(dy, dx)
    if abs(ang) > gap:
        return abs(math.hypot(dx, dy) - ring) - half_t
    ex, ey = math.cos(gap) * ring, math.sin(gap) * ring
    d1 = math.hypot(dx - ex, dy - ey)
    d2 = math.hypot(dx - ex, dy + ey)
    return min(d1, d2) - half_t


def lerp(a, b, t):
    return a + (b - a) * t


def rgb(c0, c1, t):
    return tuple(lerp(c0[i], c1[i], t) for i in range(3))


BG_TOP, BG_BOT = (27, 33, 44), (11, 14, 20)
FG_TOP, FG_BOT = (146, 227, 208), (84, 143, 214)


def pixel(x, y):
    # Returns (r, g, b, a) floats 0..255 / 0..1, supersampled.
    ar = ag = ab = aa = 0.0
    for sy in range(SS):
        for sx in range(SS):
            px = x + (sx + 0.5) / SS
            py = y + (sy + 0.5) / SS
            a = clamp01(0.5 - rounded_rect(px, py, 44.0, 188.0))
            if a <= 0.0:
                continue
            t = clamp01(py / SIZE)
            r, g, b = rgb(BG_TOP, BG_BOT, t)
            m = clamp01(0.5 - mark(px, py))
            if m > 0.0:
                fr, fg, fb = rgb(FG_TOP, FG_BOT, t)
                r = lerp(r, fr, m)
                g = lerp(g, fg, m)
                b = lerp(b, fb, m)
            ar += r * a
            ag += g * a
            ab += b * a
            aa += a
    n = SS * SS
    return ar / n, ag / n, ab / n, aa / n


def write_png(path, rows):
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))

    w, h = SIZE, SIZE
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(rows, 9)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "AppIcon.png")
    raw = bytearray()
    for y in range(SIZE):
        raw.append(0)  # filter: none
        for x in range(SIZE):
            r, g, b, a = pixel(x, y)
            # Undo the premultiplication so transparent pixels stay clean.
            if a > 0.0:
                r, g, b = r / a, g / a, b / a
            raw += bytes((int(round(clamp01(r / 255.0) * 255.0)),
                          int(round(clamp01(g / 255.0) * 255.0)),
                          int(round(clamp01(b / 255.0) * 255.0)),
                          int(round(clamp01(a) * 255.0))))
    write_png(out, bytes(raw))
    print("wrote %s (%dx%d)" % (out, SIZE, SIZE))


if __name__ == "__main__":
    main()
