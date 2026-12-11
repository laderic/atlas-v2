#!/usr/bin/env python3
"""Carimbos de mapa para o celular (0.7.3).

Os 100 carimbos de pergaminho do desktop vivem em
`apps/desktop/src/renderer/public/map-stamps/` como PNG (20 MB no
total) — peso demais para o APK. Aqui eles viram WebP de no máximo
256 px em `apps/mobile/public/map-stamps/`, que o Vite copia para o
app e o mapa desenhado carrega offline. A pasta gerada NÃO fica no
repositório (está no .gitignore): ela nasce na build, aqui e no CI.

Uso: `python3 scripts/build-map-stamps.py` (a partir de apps/mobile,
com Pillow instalado — o workflow instala antes de rodar).
"""

import os
import sys

from PIL import Image

MAX_SIZE = 256
QUALITY = 80

MOBILE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(
    MOBILE_DIR, "..", "desktop", "src", "renderer", "public", "map-stamps"
)
TARGET = os.path.join(MOBILE_DIR, "public", "map-stamps")


def main() -> int:
    if not os.path.isdir(SOURCE):
        print(f"Carimbos do desktop não encontrados: {SOURCE}", file=sys.stderr)
        return 1
    converted = 0
    total_bytes = 0
    for category in sorted(os.listdir(SOURCE)):
        source_dir = os.path.join(SOURCE, category)
        if not os.path.isdir(source_dir):
            continue
        target_dir = os.path.join(TARGET, category)
        os.makedirs(target_dir, exist_ok=True)
        for name in sorted(os.listdir(source_dir)):
            if not name.lower().endswith(".png"):
                continue
            image = Image.open(os.path.join(source_dir, name)).convert("RGBA")
            image.thumbnail((MAX_SIZE, MAX_SIZE), Image.LANCZOS)
            out = os.path.join(target_dir, name[:-4] + ".webp")
            image.save(out, "WEBP", quality=QUALITY, method=4)
            converted += 1
            total_bytes += os.path.getsize(out)
    if converted == 0:
        print("Nenhum carimbo convertido — algo está errado.", file=sys.stderr)
        return 1
    print(
        f"Carimbos do mapa: {converted} WebP "
        f"({total_bytes / 1048576:.1f} MB) em public/map-stamps/"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
