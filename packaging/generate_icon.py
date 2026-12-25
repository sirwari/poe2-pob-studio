"""Generate clean dark-and-gold 'II' crest PNG and Windows ICO icons using pure Python stdlib."""

from __future__ import annotations

import struct
import zlib
from pathlib import Path


def _render_rgba(size: int) -> bytes:
    bg = (17, 17, 16, 255)
    border = (212, 166, 82, 255)
    pillar = (235, 235, 234, 255)
    serif = (212, 166, 82, 255)

    rows = bytearray()
    b_w = max(2, size // 28)
    pad = max(3, size // 10)

    # Two vertical pillars of Roman numeral "II"
    p_top = int(size * 0.22)
    p_bot = int(size * 0.78)
    p_w = max(2, int(size * 0.11))
    p1_x0 = int(size * 0.34) - p_w // 2
    p1_x1 = p1_x0 + p_w
    p2_x0 = int(size * 0.66) - p_w // 2
    p2_x1 = p2_x0 + p_w

    s_h = max(2, int(size * 0.065))
    s_x0 = p1_x0 - max(2, int(size * 0.06))
    s_x1 = p2_x1 + max(2, int(size * 0.06))

    for y in range(size):
        rows.append(0)  # PNG filter type 0
        for x in range(size):
            in_outer = (
                pad <= x < size - pad
                and pad <= y < size - pad
                and (
                    x < pad + b_w
                    or x >= size - pad - b_w
                    or y < pad + b_w
                    or y >= size - pad - b_w
                )
            )
            in_serif = s_x0 <= x < s_x1 and (
                (p_top <= y < p_top + s_h) or (p_bot - s_h <= y < p_bot)
            )
            in_pillar = (p_top <= y < p_bot) and (
                (p1_x0 <= x < p1_x1) or (p2_x0 <= x < p2_x1)
            )
            if in_outer:
                px = border
            elif in_serif:
                px = serif
            elif in_pillar:
                px = pillar
            else:
                px = bg
            rows.extend(px)
    return bytes(rows)


def make_png(size: int = 256) -> bytes:
    raw = _render_rgba(size)

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(raw, level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def make_ico(png_sizes: tuple[int, ...] = (256, 64, 32, 16)) -> bytes:
    pngs = [(sz, make_png(sz)) for sz in png_sizes]
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = bytearray()
    payload = bytearray()
    for sz, data in pngs:
        dim = 0 if sz >= 256 else sz
        entries.extend(
            struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        )
        payload.extend(data)
        offset += len(data)
    return bytes(header + entries + payload)


def main() -> None:
    assets_dir = Path(__file__).resolve().parent.parent / "desktop" / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    (assets_dir / "icon.png").write_bytes(make_png(256))
    (assets_dir / "icon.ico").write_bytes(make_ico((256, 64, 48, 32, 16)))
    print(f"Generated icons in {assets_dir}")


if __name__ == "__main__":
    main()
