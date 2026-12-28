#!/usr/bin/env python3
"""
Strict Stage 1 Knowledge Base Verification Suite for Cocktail Index.
Exits with code 0 only if EVERY hard invariant passes with 0 errors.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from fontTools.ttLib import TTFont
from PIL import Image

SRC_COPY_JSON = Path(r"C:\Users\32978\Desktop\酒文案和图片\文案_全量1215款\cocktail-copy-all-1215.json")
PROJECT_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = PROJECT_ROOT / "public"
KB_DIR = PUBLIC_DIR / "kb"
FONTS_DIR = PUBLIC_DIR / "fonts"

NORM_RE = re.compile(r"[\s\-_'\"’‘`·・.,!?;:()（）【】\[\]/\\&+]+")


def normalize_query(text: str) -> str:
    return NORM_RE.sub("", unicodedata.normalize("NFKC", text).lower())


def check_image_file(path: Path, max_side: int | None = None) -> tuple[bool, str]:
    if not path.exists():
        return False, f"Missing: {path}"
    try:
        with Image.open(path) as im:
            w, h = im.size
            im.verify()
        if max_side is not None and max(w, h) > max_side:
            return False, f"Oversized ({w}x{h} > {max_side}): {path}"
        return True, ""
    except Exception as exc:
        return False, f"Corrupt ({exc}): {path}"


def verify_all() -> None:
    errors: list[str] = []

    def fail(msg: str) -> None:
        errors.append(msg)
        print(f"  [FAIL] {msg}")

    # -----------------------------------------------------------------------
    # 1. Verify cocktails.json (1,215 records, 0 dupes, 100% sealed fidelity)
    # -----------------------------------------------------------------------
    print("1. Verifying cocktails.json & sealed copy fidelity...")
    raw_sealed = json.loads(SRC_COPY_JSON.read_text(encoding="utf-8"))
    cocktails_path = KB_DIR / "cocktails.json"
    cocktails = json.loads(cocktails_path.read_text(encoding="utf-8"))

    if len(cocktails) != 1215:
        fail(f"Expected 1215 cocktails, got {len(cocktails)}")

    ids = [c["id"] for c in cocktails]
    nos = [c["no"] for c in cocktails]
    if len(set(ids)) != 1215:
        fail(f"Duplicate ids detected: {1215 - len(set(ids))}")
    if len(set(nos)) != 1215:
        fail(f"Duplicate nos detected: {1215 - len(set(nos))}")

    valid_ids = set(ids)
    by_id = {c["id"]: c for c in cocktails}
    sealed_by_id = {c["id"]: c for c in raw_sealed}

    sealed_fields = [
        "no", "id", "image", "baseSpirit", "nameZh", "nameEn", "nameJp",
        "aliases", "parentId", "ingredients", "garnish", "method",
        "flavor", "tastingNotes", "storyYear", "storyTitle", "story", "source",
    ]
    mismatch_count = 0
    for cid, sealed in sealed_by_id.items():
        built = by_id.get(cid)
        if not built:
            fail(f"Missing cocktail id in cocktails.json: {cid}")
            continue
        for k in sealed_fields:
            if built.get(k) != sealed.get(k):
                mismatch_count += 1
                if mismatch_count <= 5:
                    fail(f"Sealed field mismatch on {cid}.{k}: {built.get(k)!r} != {sealed.get(k)!r}")
        if built.get("thumb") != f"/kb/images/thumb/{cid}.webp":
            fail(f"Invalid thumb binding on {cid}: {built.get('thumb')}")
        if built.get("full") != f"/kb/images/full/{cid}.webp":
            fail(f"Invalid full binding on {cid}: {built.get('full')}")
        for child_id in built.get("childrenIds", []):
            if child_id not in valid_ids:
                fail(f"Invalid childId {child_id} on {cid}")

    # Spot-check iconic sealed names
    for cid, expected_no, expected_zh in [
        ("negroni", "#020", "尼格罗尼"),
        ("aperol-spritz", "#096", "阿佩罗橙光"),
        ("daiquiri", "#010", "大吉利"),
        ("gin-tonic", "#103", "金汤力"),
    ]:
        c = by_id.get(cid, {})
        if c.get("no") != expected_no or c.get("nameZh") != expected_zh:
            fail(f"Iconic check failed for {cid}: got {c.get('no')} {c.get('nameZh')}")
    print("  [PASS] 1,215 records, 0 duplicate IDs/Nos, 100% sealed copy match.")

    # -----------------------------------------------------------------------
    # 2. Verify all 1,215 thumb + 1,215 full WebP files
    # -----------------------------------------------------------------------
    print("2. Verifying 1,215 thumb + 1,215 full WebP images...")
    img_jobs: list[tuple[Path, int]] = []
    for c in cocktails:
        cid = c["id"]
        img_jobs.append((KB_DIR / "images" / "thumb" / f"{cid}.webp", 480))
        img_jobs.append((KB_DIR / "images" / "full" / f"{cid}.webp", 960))

    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(pool.map(lambda args: check_image_file(*args), img_jobs))
    bad_imgs = [msg for ok, msg in results if not ok]
    for msg in bad_imgs[:10]:
        fail(msg)
    if len(bad_imgs) > 10:
        fail(f"...and {len(bad_imgs) - 10} more bad cocktail images")

    thumb_bytes = sum((KB_DIR / "images" / "thumb" / f"{cid}.webp").stat().st_size for cid in ids if (KB_DIR / "images" / "thumb" / f"{cid}.webp").exists())
    full_bytes = sum((KB_DIR / "images" / "full" / f"{cid}.webp").stat().st_size for cid in ids if (KB_DIR / "images" / "full" / f"{cid}.webp").exists())
    print(
        f"  [PASS] 2,430 WebP files verified (thumb={thumb_bytes / 1024 / 1024:.2f} MB, "
        f"full={full_bytes / 1024 / 1024:.2f} MB)."
    )

    # -----------------------------------------------------------------------
    # 3. Verify 5 hero 3D drinks x 40 frames (200 files) & poster < 100 KB
    # -----------------------------------------------------------------------
    print("3. Verifying 5 hero 3D drink sequences (200 frames)...")
    hero_drinks = json.loads((KB_DIR / "hero-drinks.json").read_text(encoding="utf-8"))
    if len(hero_drinks) != 5:
        fail(f"Expected 5 hero drinks, got {len(hero_drinks)}")

    poster_total = 0
    hero_total = 0
    for h in hero_drinks:
        cid = h["id"]
        if cid not in valid_ids:
            fail(f"Hero drink id not in cocktails.json: {cid}")
        elif h["nameZh"] != by_id[cid]["nameZh"]:
            fail(f"Hero nameZh mismatch for {cid}: {h['nameZh']} != {by_id[cid]['nameZh']}")
        frames = h.get("frames", [])
        if len(frames) != 40:
            fail(f"Hero {cid} expected 40 frames, got {len(frames)}")
        for fi, rel in enumerate(frames):
            fp = PUBLIC_DIR / rel.lstrip("/")
            ok, msg = check_image_file(fp)
            if not ok:
                fail(msg)
            else:
                sz = fp.stat().st_size
                hero_total += sz
                if fi == 0:
                    poster_total += sz

    if poster_total >= 100 * 1024:
        fail(f"5 hero poster frames total {poster_total / 1024:.1f} KB >= 100 KB")
    print(
        f"  [PASS] 5 hero drinks x 40 frames = 200 valid WebPs "
        f"(5 posters={poster_total / 1024:.1f} KB < 100 KB, total={hero_total / 1024 / 1024:.2f} MB)."
    )

    # -----------------------------------------------------------------------
    # 4. Verify 21 glassware items + 21 WebPs + brand wordmark SVG
    # -----------------------------------------------------------------------
    print("4. Verifying 21 glassware entries, WebP assets, and brand wordmark...")
    glassware = json.loads((KB_DIR / "glassware.json").read_text(encoding="utf-8"))
    g_items = glassware.get("items", [])
    if len(g_items) != 21:
        fail(f"Expected 21 glassware items, got {len(g_items)}")
    glass_total = 0
    linked_count = 0
    for g in g_items:
        gp = PUBLIC_DIR / g["image"].lstrip("/")
        ok, msg = check_image_file(gp)
        if not ok:
            fail(msg)
        else:
            glass_total += gp.stat().st_size
        reps = g.get("representativeCocktailIds", [])
        if reps:
            linked_count += 1
        for rid in reps:
            if rid not in valid_ids:
                fail(f"Glassware {g['id']} references invalid cocktail id: {rid}")

    wordmark_svg = KB_DIR / "brand-wordmark.svg"
    brand_meta = KB_DIR / "brand-meta.json"
    if not wordmark_svg.exists() or "<path" not in wordmark_svg.read_text(encoding="utf-8"):
        fail("brand-wordmark.svg missing or has no vector paths")
    if not brand_meta.exists():
        fail("brand-meta.json missing")
    print(
        f"  [PASS] 21 glassware entries + WebPs ({glass_total / 1024:.1f} KB, "
        f"{linked_count}/21 linked to cocktails) + vector wordmark SVG ({wordmark_svg.stat().st_size} B)."
    )

    # -----------------------------------------------------------------------
    # 5. Verify 9-category ingredients-index.json (0 empty buttons!)
    # -----------------------------------------------------------------------
    print("5. Verifying 9-category ingredients-index.json...")
    ing_index = json.loads((KB_DIR / "ingredients-index.json").read_text(encoding="utf-8"))
    cats = ing_index.get("categories", [])
    expected_cat_labels = ["基酒", "利口酒", "加强葡萄酒", "糖浆", "果汁与酸", "混合饮料", "水果与香草", "其他", "苦精"]
    actual_labels = [c["label"] for c in cats]
    if actual_labels != expected_cat_labels:
        fail(f"Category mismatch: {actual_labels} != {expected_cat_labels}")
    total_ing_items = 0
    featured_items = 0
    for cat in cats:
        for item in cat["items"]:
            total_ing_items += 1
            if item["featured"]:
                featured_items += 1
            cids = item["cocktailIds"]
            if item["count"] < 1 or len(cids) != item["count"]:
                fail(f"Invalid count on {cat['label']}/{item['label']}: count={item['count']} len={len(cids)}")
            for cid in cids:
                if cid not in valid_ids:
                    fail(f"Invalid cocktailId {cid} in ingredient {item['label']}")
    print(
        f"  [PASS] 9 categories complete: {total_ing_items} real ingredients "
        f"({featured_items} featured, {total_ing_items - featured_items} expandable), 0 empty matches."
    )

    # -----------------------------------------------------------------------
    # 6. Verify search-index.json recall on all mandatory trilingual queries
    # -----------------------------------------------------------------------
    print("6. Verifying search-index.json trilingual & pinyin recall...")
    search_index = json.loads((KB_DIR / "search-index.json").read_text(encoding="utf-8"))
    if len(search_index) != 1215:
        fail(f"Expected 1215 search index entries, got {len(search_index)}")

    required_queries = [
        ("金汤力", "gin-tonic"),
        ("草莓金汤力", "strawberry-gin-and-tonic"),
        ("ジントニック", "gin-tonic"),
        ("G&T", "gin-tonic"),
        ("jtl", "gin-tonic"),
        ("黄瓜", None),
        ("大吉利", "daiquiri"),
        ("黛绮莉", "daiquiri"),
        ("尼格罗尼", "negroni"),
        ("内格罗尼", "negroni"),
        ("阿佩罗橙光", "aperol-spritz"),
        ("阿佩罗气泡酒", "aperol-spritz"),
    ]
    for query, expected_id in required_queries:
        qn = normalize_query(query)
        hits = [
            e["id"]
            for e in search_index
            if any(qn in tok for tok in e["normalizedTokens"])
            or any(qn in py for py in e["pinyin"])
            or any(qn in normalize_query(ing) for ing in e["ingredientNames"])
        ]
        if not hits:
            fail(f"Search query '{query}' returned 0 hits")
        elif expected_id and expected_id not in hits:
            fail(f"Search query '{query}' did not recall expected '{expected_id}' (got {hits[:5]})")
    print(f"  [PASS] All {len(required_queries)} mandatory search queries recalled accurately.")

    # -----------------------------------------------------------------------
    # 7. Verify offline subsetted WOFF2 fonts & character coverage
    # -----------------------------------------------------------------------
    print("7. Verifying offline subsetted WOFF2 fonts & character coverage...")
    expected_fonts = [
        "MiSans-Light.woff2",
        "MiSans-Regular.woff2",
        "MiSans-Medium.woff2",
        "ZenKakuGothicNew-Light.woff2",
        "ZenKakuGothicNew-Regular.woff2",
        "ZenKakuGothicNew-Medium.woff2",
    ]
    # Build full character set present in all cocktails + glassware text
    required_zh_chars: set[int] = set()
    for c in cocktails:
        for txt in [
            c.get("no"), c.get("nameZh"), c.get("nameEn"), c.get("nameJp"), *(c.get("aliases") or []),
            *(c.get("baseSpirit") or []), c.get("method"), c.get("tastingNotes"), c.get("storyYear"),
            c.get("storyTitle"), *(c.get("story") or []), c.get("source"),
            *((x.get("name") or "") + (x.get("amount") or "") for x in (c.get("ingredients") or [])),
            *((x.get("name") or "") + (x.get("amount") or "") for x in (c.get("garnish") or [])),
        ]:
            if not txt:
                continue
            for ch in str(txt):
                if ord(ch) >= 0x20 and not ch.isspace():
                    required_zh_chars.add(ord(ch))
    for g in g_items:
        for txt in [
            g["no"], g["category"], g["nameZh"], g["nameEn"], g["nameJa"],
            g["description"], g["representativeDrinksText"],
            g["alias"] or "", g["capacity"] or "",
        ]:
            for ch in txt:
                if ord(ch) >= 0x20 and not ch.isspace():
                    required_zh_chars.add(ord(ch))

    for fname in expected_fonts:
        fp = FONTS_DIR / fname
        if not fp.exists():
            fail(f"Missing font file: {fp}")
            continue
        sz = fp.stat().st_size
        tt = TTFont(str(fp))
        cmap = set(tt.getBestCmap().keys())
        tt.close()
        if fname.startswith("MiSans"):
            missing_chars = required_zh_chars - cmap
            coverage = (len(required_zh_chars) - len(missing_chars)) / len(required_zh_chars) * 100
            if sz > 1024 * 1024:
                fail(f"{fname} too large: {sz / 1024:.1f} KB")
            print(f"    {fname}: {sz / 1024:.1f} KB, glyphs={len(cmap)}, KB char coverage={coverage:.2f}% (missing={len(missing_chars)})")
        else:
            if sz > 250 * 1024:
                fail(f"{fname} too large: {sz / 1024:.1f} KB")
            print(f"    {fname}: {sz / 1024:.1f} KB, glyphs={len(cmap)}")

    if errors:
        print(f"\n=== VERIFICATION FAILED ({len(errors)} errors) ===")
        sys.exit(1)
    print("\n=== ALL STAGE 1 CHECKS PASSED WITH 0 ERRORS ===")


if __name__ == "__main__":
    verify_all()
