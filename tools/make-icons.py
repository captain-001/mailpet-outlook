#!/usr/bin/env python3
"""Generates the add-in icon PNGs from simple vector-ish shapes.

Committed icons live in public/icons/. Re-run after changing the palette:

    python tools/make-icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"

CREAM = (255, 243, 226)
ACCENT = (207, 106, 47)
ACCENT_DARK = (150, 72, 28)
INK = (43, 38, 36)
WHITE = (255, 255, 255)


def draw(size: int) -> Image.Image:
    scale = 8  # supersample for smooth edges
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    pad = int(n * 0.04)
    radius = int(n * 0.24)
    draw.rounded_rectangle([pad, pad, n - pad, n - pad], radius=radius, fill=CREAM)

    # head
    head = [int(n * 0.18), int(n * 0.24), int(n * 0.82), int(n * 0.80)]
    draw.ellipse(head, fill=ACCENT)

    # ears
    ear = int(n * 0.08)
    draw.polygon(
        [(int(n * 0.26), int(n * 0.30)), (int(n * 0.22), int(n * 0.12)), (int(n * 0.42), int(n * 0.22))],
        fill=ACCENT,
    )
    draw.polygon(
        [(int(n * 0.74), int(n * 0.30)), (int(n * 0.78), int(n * 0.12)), (int(n * 0.58), int(n * 0.22))],
        fill=ACCENT,
    )

    # eyes
    eye_w = int(n * 0.10)
    eye_h = int(n * 0.12)
    for cx in (int(n * 0.38), int(n * 0.62)):
        draw.ellipse(
            [cx - eye_w // 2, int(n * 0.46), cx + eye_w // 2, int(n * 0.46) + eye_h],
            fill=WHITE,
        )
        dot = max(2, int(eye_w * 0.42))
        draw.ellipse([cx - dot // 2, int(n * 0.49), cx + dot // 2, int(n * 0.49) + dot], fill=INK)

    # nose
    draw.polygon(
        [(int(n * 0.46), int(n * 0.62)), (int(n * 0.54), int(n * 0.62)), (int(n * 0.50), int(n * 0.68))],
        fill=WHITE,
    )

    # envelope badge
    bx0, by0 = int(n * 0.66), int(n * 0.66)
    bx1, by1 = int(n * 0.92), int(n * 0.88)
    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=int(n * 0.05), fill=WHITE, outline=ACCENT_DARK, width=max(2, int(n * 0.015)))
    draw.line([(bx0, by0 + int(n * 0.02)), ((bx0 + bx1) // 2, (by0 + by1) // 2), (bx1, by0 + int(n * 0.02))], fill=ACCENT_DARK, width=max(2, int(n * 0.015)))

    return image.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 64, 80, 128):
        draw(size).save(OUT / f"icon-{size}.png")
        print(f"wrote public/icons/icon-{size}.png")


if __name__ == "__main__":
    main()
