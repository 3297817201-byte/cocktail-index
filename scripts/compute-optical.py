#!/usr/bin/env python3
"""
Batch-scan all 1,215 cocktail full/*.webp and thumb/*.webp images to compute
exact non-white optical bounding boxes (bottomPadRatio, contentHeightRatio,
contentWidthRatio, visualMassRatio, centerX/Y, opticalScale) and write the
lightweight `optical` field into public/kb/cocktails.json and hero-drinks.json.
"""

from __future__ import annotations

import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
KB_DIR = ROOT / "public" / "kb"
FULL_DIR = KB_DIR / "images" / "full"
THUMB_DIR = KB_DIR / "images" / "thumb"
COCKTAILS_JSON = KB_DIR / "cocktails.json"
HERO_JSON = KB_DIR / "hero-drinks.json"

HERO_FLAVOR_TAGS: dict[str, str] = {
    "gin-tonic": "杜松子松针 · 青柠微苦",
    "negroni": "苦橙草本 · 醇厚甘苦",
    "cosmopolitan": "蔓越莓酸甜 · 柑橘清香",
    "mojito": "鲜薄荷 · 青柠气泡",
    "aperol-spritz": "蜜橙微苦 · 起泡轻盈",
}


def measure_image(path: Path) -> dict[str, float]:
    with Image.open(path) as im:
        w, h = im.size
        arr = np.asarray(im)

    if arr.ndim == 3 and arr.shape[2] == 4:
        rgb = arr[:, :, :3]
        alpha = arr[:, :, 3]
        non_white = (alpha > 20) & (
            (rgb[:, :, 0] < 242) | (rgb[:, :, 1] < 242) | (rgb[:, :, 2] < 242)
        )
    else:
        rgb = arr[:, :, :3] if arr.ndim == 3 else np.stack([arr, arr, arr], axis=-1)
        non_white = (rgb[:, :, 0] < 242) | (rgb[:, :, 1] < 242) | (rgb[:, :, 2] < 242)

    row_counts = non_white.sum(axis=1)
    col_counts = non_white.sum(axis=0)

    # Require >= 2 foreground pixels per row/col to ignore stray compression specks
    valid_rows = np.where(row_counts >= 2)[0]
    valid_cols = np.where(col_counts >= 2)[0]

    if len(valid_rows) == 0 or len(valid_cols) == 0:
        valid_rows = np.where(row_counts >= 1)[0]
        valid_cols = np.where(col_counts >= 1)[0]

    if len(valid_rows) == 0 or len(valid_cols) == 0:
        return {
            "leftPadRatio": 0.1,
            "rightPadRatio": 0.1,
            "topPadRatio": 0.08,
            "bottomPadRatio": 0.08,
            "contentWidthRatio": 0.8,
            "contentHeightRatio": 0.84,
            "visualMassRatio": 0.28,
            "centerXRatio": 0.5,
            "centerYRatio": 0.5,
        }

    y0 = int(valid_rows[0])
    y1 = int(valid_rows[-1])
    x0 = int(valid_cols[0])
    x1 = int(valid_cols[-1])

    fg_count = int(non_white.sum())
    mass_ratio = fg_count / float(w * h)

    ys, xs = np.where(non_white)
    cx = float(xs.mean()) / float(w) if len(xs) else 0.5
    cy = float(ys.mean()) / float(h) if len(ys) else 0.5

    return {
        "leftPadRatio": round(x0 / float(w), 4),
        "rightPadRatio": round((w - 1 - x1) / float(w), 4),
        "topPadRatio": round(y0 / float(h), 4),
        "bottomPadRatio": round((h - 1 - y1) / float(h), 4),
        "contentWidthRatio": round((x1 - x0 + 1) / float(w), 4),
        "contentHeightRatio": round((y1 - y0 + 1) / float(h), 4),
        "visualMassRatio": round(mass_ratio, 4),
        "centerXRatio": round(cx, 4),
        "centerYRatio": round(cy, 4),
    }


def compute_optical_scale(m: dict[str, float]) -> float:
    """
    Compute a gentle optical volume normalization factor for grid cards so
    slender flutes, wide coupes, and heavy rocks glasses feel balanced in one row
    while strictly preventing top or side clipping.
    """
    ch = max(0.35, m["contentHeightRatio"])
    cw = max(0.18, m["contentWidthRatio"])
    mass = max(0.08, m["visualMassRatio"])

    # Height normalization gently pulls extreme heights toward 0.84 without flattening natural silhouette differences
    height_factor = (0.84 / ch) ** 0.35
    # Visual mass normalization gently balances heavy bowls vs slender flutes
    mass_factor = (0.27 / mass) ** 0.14
    scale = height_factor * mass_factor

    # Guard against clipping top or horizontal edges inside the square frame
    max_h_scale = 0.94 / ch
    max_w_scale = 0.88 / cw
    scale = min(scale, max_h_scale, max_w_scale)
    scale = max(0.86, min(1.08, scale))
    return round(scale, 4)


def process_one(cocktail: dict[str, Any]) -> tuple[str, dict[str, float]]:
    cid = cocktail["id"]
    full_path = FULL_DIR / f"{cid}.webp"
    thumb_path = THUMB_DIR / f"{cid}.webp"

    if not full_path.exists():
        raise FileNotFoundError(f"Missing full image: {full_path}")
    if not thumb_path.exists():
        raise FileNotFoundError(f"Missing thumb image: {thumb_path}")

    full_m = measure_image(full_path)
    thumb_m = measure_image(thumb_path)

    optical = {
        "leftPadRatio": full_m["leftPadRatio"],
        "rightPadRatio": full_m["rightPadRatio"],
        "topPadRatio": full_m["topPadRatio"],
        "bottomPadRatio": full_m["bottomPadRatio"],
        "contentWidthRatio": full_m["contentWidthRatio"],
        "contentHeightRatio": full_m["contentHeightRatio"],
        "visualMassRatio": full_m["visualMassRatio"],
        "centerXRatio": full_m["centerXRatio"],
        "centerYRatio": full_m["centerYRatio"],
        "opticalScale": compute_optical_scale(thumb_m),
        "thumbBottomPadRatio": thumb_m["bottomPadRatio"],
        "thumbContentHeightRatio": thumb_m["contentHeightRatio"],
    }
    return cid, optical


def main() -> None:
    t0 = time.perf_counter()
    cocktails: list[dict[str, Any]] = json.loads(COCKTAILS_JSON.read_text(encoding="utf-8"))
    hero_drinks: list[dict[str, Any]] = json.loads(HERO_JSON.read_text(encoding="utf-8"))

    optical_by_id: dict[str, dict[str, float]] = {}
    errors: list[str] = []

    with ThreadPoolExecutor(max_workers=8) as pool:
        for cid, opt in pool.map(process_one, cocktails):
            optical_by_id[cid] = opt

    for c in cocktails:
        cid = c["id"]
        if cid not in optical_by_id:
            errors.append(cid)
            continue
        c["optical"] = optical_by_id[cid]

    if errors:
        raise RuntimeError(f"Failed optical calculation for {len(errors)} cocktails: {errors[:5]}")

    COCKTAILS_JSON.write_text(
        json.dumps(cocktails, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    by_id = {c["id"]: c for c in cocktails}
    for h in hero_drinks:
        cid = h["id"]
        c = by_id[cid]
        h["full"] = c["full"]
        h["thumb"] = c["thumb"]
        h["flavorTag"] = HERO_FLAVOR_TAGS.get(cid, c.get("tastingNotes", ""))
        h["optical"] = optical_by_id[cid]

    HERO_JSON.write_text(
        json.dumps(hero_drinks, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    elapsed = time.perf_counter() - t0
    bot_pads = [v["bottomPadRatio"] for v in optical_by_id.values()]
    heights = [v["contentHeightRatio"] for v in optical_by_id.values()]
    scales = [v["opticalScale"] for v in optical_by_id.values()]

    print(f"Processed {len(optical_by_id)} / {len(cocktails)} cocktails (full + thumb = {len(optical_by_id)*2} images) in {elapsed:.2f}s, 0 errors.")
    print(f"bottomPadRatio:     min={min(bot_pads):.4f}, median={np.median(bot_pads):.4f}, max={max(bot_pads):.4f}")
    print(f"contentHeightRatio: min={min(heights):.4f}, median={np.median(heights):.4f}, max={max(heights):.4f}")
    print(f"opticalScale:       min={min(scales):.4f}, median={np.median(scales):.4f}, max={max(scales):.4f}")
    print("\nHero 5 optical metrics:")
    for h in hero_drinks:
        o = h["optical"]
        print(
            f"  {h['id']:14s} botPad={o['bottomPadRatio']:.4f} "
            f"H={o['contentHeightRatio']:.4f} W={o['contentWidthRatio']:.4f} "
            f"mass={o['visualMassRatio']:.4f} scale={o['opticalScale']:.4f}"
        )


if __name__ == "__main__":
    main()
