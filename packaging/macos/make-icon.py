#!/usr/bin/env python3
"""Rasterize the systo Compare app icon (1024x1024 PNG) with the Python stdlib only.

Geometry and colors mirror AppIcon.svg (the source of truth): an 824x824
squircle body on a 1024 canvas filled #0a0a0a with a 1 px #262626 inner edge,
holding a task-runner waterfall of pill bars in the blood-theme palette.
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
SS = 3  # samples per axis for smooth pill and squircle edges

# Body and edge (Apple icon grid: 824x824 centered, ~22.4% corner radius).
BODY = 824.0
BODY_X = BODY_Y = (SIZE - BODY) / 2.0
BODY_R = 184.6
EDGE_W = 1.0

BG = (0x0a, 0x0a, 0x0a)
EDGE = (0x26, 0x26, 0x26)
RED = (0xdc, 0x1f, 0x3a)
BONE = (0xe3, 0xe1, 0xdd)
SAND = (0xd1, 0xbc, 0x8c)
STONE = (0xa8, 0xa1, 0x95)

BAR_H = 42.0
BAR_R = 21.0
# (x, y, width, color) — same rows as AppIcon.svg.
BARS = [
    (280.0, 363.0, 400.0, RED),
    (320.0, 427.0, 230.0, RED),
    (566.0, 427.0, 180.0, BONE),
    (360.0, 491.0, 330.0, RED),
    (400.0, 555.0, 160.0, SAND),
    (576.0, 555.0, 170.0, RED),
    (440.0, 619.0, 180.0, RED),
    (636.0, 619.0, 108.0, STONE),
]


def inside_round_rect(px, py, x0, y0, w, h, r):
    cx, cy = x0 + w / 2.0, y0 + h / 2.0
    qx = abs(px - cx) - (w / 2.0 - r)
    qy = abs(py - cy) - (h / 2.0 - r)
    if qx <= 0.0 and qy <= 0.0:
        return True
    ax, ay = (qx if qx > 0.0 else 0.0), (qy if qy > 0.0 else 0.0)
    return ax * ax + ay * ay <= r * r


def sample(px, py):
    """Returns (r, g, b, a) for one sample, premultiplied by body coverage."""
    if not inside_round_rect(px, py, BODY_X, BODY_Y, BODY, BODY, BODY_R):
        return 0.0, 0.0, 0.0, 0.0
    # 1 px inner edge: inside the body but within EDGE_W of the outer boundary.
    in_inner = inside_round_rect(px, py, BODY_X + EDGE_W, BODY_Y + EDGE_W,
                                 BODY - 2.0 * EDGE_W, BODY - 2.0 * EDGE_W,
                                 BODY_R - EDGE_W)
    r, g, b = BG
    if not in_inner:
        r, g, b = EDGE
    for x, y, w, color in BARS:
        if inside_round_rect(px, py, x, y, w, BAR_H, BAR_R):
            r, g, b = color
            break
    return float(r), float(g), float(b), 1.0


def write_png(path, rows):
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))

    ihdr = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", zlib.compress(rows, 9)))
        f.write(chunk(b"IEND", b""))


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "AppIcon.png")
    raw = bytearray()
    n = SS * SS
    inv = 1.0 / n
    for y in range(SIZE):
        raw.append(0)
        for x in range(SIZE):
            sr = sg = sb = sa = 0.0
            for sy in range(SS):
                py = y + (sy + 0.5) / SS
                for sx in range(SS):
                    px = x + (sx + 0.5) / SS
                    r, g, b, a = sample(px, py)
                    sr += r * a
                    sg += g * a
                    sb += b * a
                    sa += a
            a = sa * inv
            if a > 0.0:
                sr /= sa
                sg /= sa
                sb /= sa
            raw += bytes((int(round(sr)), int(round(sg)), int(round(sb)),
                          int(round(a * 255.0))))
    write_png(out, bytes(raw))
    print("wrote %s (%dx%d)" % (out, SIZE, SIZE))


if __name__ == "__main__":
    main()
