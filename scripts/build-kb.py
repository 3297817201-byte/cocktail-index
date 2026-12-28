#!/usr/bin/env python3
"""
Unified Knowledge Base Pipeline for Cocktail Index (鸡尾酒博物馆).

Single Source of Truth:
- Reads sealed copy & imagery strictly read-only from authoritative source directories.
- Binds every image, search entry, ingredient filter, hero 3D drink, and glassware
  representative drink strictly by unique cocktail `id`.
- Outputs all web-ready assets under `public/kb/` and `public/fonts/`.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
import time
import unicodedata
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from PIL import Image
from pypdf import PdfReader
from pypinyin import Style, lazy_pinyin

# ---------------------------------------------------------------------------
# Authoritative READ-ONLY source paths (NEVER modify, move, or delete!)
# ---------------------------------------------------------------------------
SRC_COPY_JSON = Path(r"C:\Users\32978\Desktop\酒文案和图片\文案_全量1215款\cocktail-copy-all-1215.json")
SRC_IMAGES_DIR = Path(r"C:\Users\32978\Desktop\酒文案和图片\images")
SRC_PREVIEW_DIR = Path(r"C:\Users\32978\orca\projects\Home\cocktail-home-preview-1225")
SRC_AI_FILE = SRC_PREVIEW_DIR / "Cocktail-Index-Home.ai"
SRC_PREVIEW_HTML = SRC_PREVIEW_DIR / "Cocktail-Preview-v2.html"
SRC_CODEX_HTML = Path(
    r"C:\Users\32978\Documents\Codex\2026-12-13\cocktail-index-v1-cocktail-index-swiss"
    r"\outputs\cocktail-index\dist\Cocktail-Index.html"
)
SRC_FONT_DIRS = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts",
    Path(r"C:\Windows\Fonts"),
]

# ---------------------------------------------------------------------------
# Output paths inside project root
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = PROJECT_ROOT / "public"
KB_DIR = PUBLIC_DIR / "kb"
KB_THUMB_DIR = KB_DIR / "images" / "thumb"
KB_FULL_DIR = KB_DIR / "images" / "full"
KB_HERO_DIR = KB_DIR / "hero"
KB_GLASS_DIR = KB_DIR / "glassware"
FONTS_OUT_DIR = PUBLIC_DIR / "fonts"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
NORM_RE = re.compile(r"[\s\-_'\"’‘`·・.,!?;:()（）【】\[\]/\\&+]+")
CJK_RE = re.compile(r"[\u4e00-\u9fff]")


def normalize_token(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFKC", text).lower()
    return NORM_RE.sub("", s)


def compute_pinyin_variants(text: str) -> list[str]:
    if not text or not CJK_RE.search(text):
        return []
    # Extract CJK + alphanumeric segments
    clean = re.sub(r"[^\u4e00-\u9fff0-9a-zA-Z]+", "", unicodedata.normalize("NFKC", text))
    if not clean:
        return []
    full = "".join(lazy_pinyin(clean, style=Style.NORMAL)).lower()
    initials = "".join(lazy_pinyin(clean, style=Style.FIRST_LETTER)).lower()
    out: list[str] = []
    for cand in (full, initials):
        cand_clean = normalize_token(cand)
        if cand_clean and cand_clean not in out:
            out.append(cand_clean)
    return out


def compute_english_acronyms(name_en: str) -> list[str]:
    """Generate natural acronyms like 'Gin & Tonic' -> ['gt', 'gat']."""
    if not name_en:
        return []
    words = re.findall(r"[A-Za-z0-9]+", unicodedata.normalize("NFKC", name_en))
    if len(words) < 2:
        return []
    stop = {"and", "the", "of", "in", "on", "a", "an", "de", "la", "le", "du", "with"}
    out: list[str] = []
    # All words initials
    all_init = "".join(w[0].lower() for w in words)
    if len(all_init) >= 2:
        out.append(all_init)
    # Content words initials (e.g., Gin & Tonic -> gt, Gin and Tonic -> gt)
    content = [w for w in words if w.lower() not in stop]
    if len(content) >= 2:
        c_init = "".join(w[0].lower() for w in content)
        if c_init not in out:
            out.append(c_init)
    return out


def write_json(path: Path, data: Any, compact: bool = False) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = (
        json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if compact
        else json.dumps(data, ensure_ascii=False, indent=2)
    )
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


# ---------------------------------------------------------------------------
# A. 1,215 Cocktails Data + Dual-Tier WebP Gallery
# ---------------------------------------------------------------------------
def _encode_one_cocktail_image(
    cid: str,
    src_path: Path,
    thumb_path: Path,
    full_path: Path,
    force: bool,
) -> tuple[str, bool]:
    src_mtime = src_path.stat().st_mtime
    need_thumb = force or (not thumb_path.exists()) or (thumb_path.stat().st_mtime < src_mtime)
    need_full = force or (not full_path.exists()) or (full_path.stat().st_mtime < src_mtime)
    if not need_thumb and not need_full:
        return cid, False

    with Image.open(src_path) as im:
        im = im.convert("RGB")
        # All 1,215 source PNGs share uniform 1254x1254 square composition and glass baseline.
        # Keep original framing & proportional scaling to preserve exact glass baseline alignment.
        if need_full:
            full_im = im.copy()
            full_im.thumbnail((960, 960), Image.Resampling.LANCZOS)
            full_im.save(full_path, "WEBP", quality=86, method=4)
        if need_thumb:
            thumb_im = im.copy()
            thumb_im.thumbnail((480, 480), Image.Resampling.LANCZOS)
            thumb_im.save(thumb_path, "WEBP", quality=82, method=4)
    return cid, True


def build_cocktails_and_images(force: bool, skip_images: bool) -> list[dict[str, Any]]:
    print("[A] Loading sealed 1,215 cocktails copy & generating dual-tier WebP images...")
    raw_items: list[dict[str, Any]] = json.loads(SRC_COPY_JSON.read_text(encoding="utf-8"))
    if len(raw_items) != 1215:
        raise ValueError(f"Expected 1215 records in sealed JSON, found {len(raw_items)}")

    # Precompute childrenIds strictly by unique id
    children_map: dict[str, list[str]] = defaultdict(list)
    seen_ids: set[str] = set()
    for item in raw_items:
        cid = item["id"]
        if cid in seen_ids:
            raise ValueError(f"Duplicate cocktail id detected: {cid}")
        seen_ids.add(cid)
        pid = item.get("parentId")
        if pid:
            children_map[pid].append(cid)

    KB_THUMB_DIR.mkdir(parents=True, exist_ok=True)
    KB_FULL_DIR.mkdir(parents=True, exist_ok=True)

    cocktails_out: list[dict[str, Any]] = []
    image_jobs: list[tuple[str, Path, Path, Path]] = []

    for item in raw_items:
        cid = item["id"]
        src_img = SRC_IMAGES_DIR / item["image"]
        if not src_img.exists():
            raise FileNotFoundError(f"Missing source image for {cid}: {src_img}")

        thumb_path = KB_THUMB_DIR / f"{cid}.webp"
        full_path = KB_FULL_DIR / f"{cid}.webp"
        image_jobs.append((cid, src_img, thumb_path, full_path))

        # Preserve every sealed field verbatim; append bound KB asset paths & childrenIds
        enriched = dict(item)
        enriched["thumb"] = f"/kb/images/thumb/{cid}.webp"
        enriched["full"] = f"/kb/images/full/{cid}.webp"
        enriched["childrenIds"] = children_map.get(cid, [])
        cocktails_out.append(enriched)

    if not skip_images:
        t0 = time.perf_counter()
        workers = min(16, (os.cpu_count() or 4) * 2)
        encoded = 0
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [
                pool.submit(_encode_one_cocktail_image, cid, src, tp, fp, force)
                for cid, src, tp, fp in image_jobs
            ]
            for fut in as_completed(futs):
                _, did_encode = fut.result()
                if did_encode:
                    encoded += 1
        dt = time.perf_counter() - t0
        print(f"    WebP gallery ready: {len(image_jobs)}x2 images ({encoded} encoded in {dt:.1f}s)")
    else:
        print("    Skipped image encoding (--skip-images)")

    size = write_json(KB_DIR / "cocktails.json", cocktails_out, compact=False)
    print(f"    Wrote public/kb/cocktails.json ({size / 1024:.1f} KB, {len(cocktails_out)} entries)")
    return cocktails_out


# ---------------------------------------------------------------------------
# B. Millisecond Trilingual Search Index
# ---------------------------------------------------------------------------
def build_search_index(cocktails: list[dict[str, Any]]) -> list[dict[str, Any]]:
    print("[B] Building trilingual + pinyin search index...")
    entries: list[dict[str, Any]] = []

    for c in cocktails:
        cid = c["id"]
        no = c["no"]
        name_zh = c.get("nameZh", "")
        name_en = c.get("nameEn", "")
        name_ja = c.get("nameJp", "")
        aliases = list(c.get("aliases") or [])
        base_spirit = list(c.get("baseSpirit") or [])
        parent_id = c.get("parentId")
        children_ids = c.get("childrenIds") or []

        # Classic mother cocktail: root drink (no parentId) that either has variants or is in core #001-#120 classics
        no_num = int(re.sub(r"\D", "", no) or "9999")
        is_classic = parent_id is None and (len(children_ids) > 0 or no_num <= 120)

        # Unique ingredient + garnish names
        ing_names: list[str] = []
        seen_ing: set[str] = set()
        for src_list in (c.get("ingredients") or [], c.get("garnish") or []):
            for x in src_list:
                nm = (x.get("name") or "").strip()
                if nm and nm not in seen_ing:
                    seen_ing.add(nm)
                    ing_names.append(nm)

        # Pinyin for nameZh and Chinese aliases
        pinyin_list: list[str] = []
        for s in [name_zh, *aliases]:
            for py in compute_pinyin_variants(s):
                if py not in pinyin_list:
                    pinyin_list.append(py)

        # Normalized searchable tokens (trilingual names, aliases, acronyms, pinyin, base spirits, ingredients)
        tokens: list[str] = []
        seen_tok: set[str] = set()

        def add_tok(val: str) -> None:
            nt = normalize_token(val)
            if nt and nt not in seen_tok:
                seen_tok.add(nt)
                tokens.append(nt)

        add_tok(cid)
        add_tok(no)
        add_tok(name_zh)
        add_tok(name_en)
        add_tok(name_ja)
        for al in aliases:
            add_tok(al)
        for acr in compute_english_acronyms(name_en):
            add_tok(acr)
        for al in aliases:
            for acr in compute_english_acronyms(al):
                add_tok(acr)
        for py in pinyin_list:
            add_tok(py)
        for bs in base_spirit:
            add_tok(bs)
        for ing in ing_names:
            add_tok(ing)

        entries.append(
            {
                "id": cid,
                "no": no,
                "nameZh": name_zh,
                "nameEn": name_en,
                "nameJa": name_ja,
                "aliases": aliases,
                "baseSpirit": base_spirit,
                "parentId": parent_id,
                "isClassic": is_classic,
                "ingredientNames": ing_names,
                "pinyin": pinyin_list,
                "normalizedTokens": tokens,
            }
        )

    size = write_json(KB_DIR / "search-index.json", entries, compact=True)
    print(f"    Wrote public/kb/search-index.json ({size / 1024:.1f} KB, {len(entries)} entries)")
    return entries


# ---------------------------------------------------------------------------
# C. 9-Category Real Ingredients Filter Index (Aligned with AI Artboard 5)
# ---------------------------------------------------------------------------
CATEGORY_DEFS = [
    # Left column (column 0)
    {"id": "base-spirit", "label": "基酒", "column": 0, "row": 0},
    {"id": "liqueur", "label": "利口酒", "column": 0, "row": 1},
    {"id": "fortified-wine", "label": "加强葡萄酒", "column": 0, "row": 2},
    # Middle column (column 1)
    {"id": "syrup", "label": "糖浆", "column": 1, "row": 0},
    {"id": "juice-acid", "label": "果汁与酸", "column": 1, "row": 1},
    {"id": "mixer", "label": "混合饮料", "column": 1, "row": 2},
    # Right column (column 2)
    {"id": "fruit-herb", "label": "水果与香草", "column": 2, "row": 0},
    {"id": "other", "label": "其他", "column": 2, "row": 1},
    {"id": "bitters", "label": "苦精", "column": 2, "row": 2},
]

# Canonical rules: (category_id, item_id, label, featured, match_patterns)
# Each pattern is a regex matched against raw ingredient/garnish names.
INGREDIENT_RULES: list[tuple[str, str, str, bool, list[str]]] = [
    # --- 1. 基酒 (Left Row 0) ---
    ("base-spirit", "gin", "金酒", True, [r"金酒", r"琴酒"]),
    ("base-spirit", "vodka", "伏特加", True, [r"伏特加"]),
    ("base-spirit", "whisky", "威士忌", True, [r"威士忌", r"波本"]),
    ("base-spirit", "rum", "朗姆酒", True, [r"朗姆"]),
    ("base-spirit", "tequila", "龙舌兰", True, [r"龙舌兰(?!糖浆)"]),
    ("base-spirit", "brandy", "白兰地", True, [r"干邑", r"白兰地", r"卡尔瓦多斯", r"雅文邑", r"皮斯科"]),
    ("base-spirit", "mezcal", "梅斯卡尔", False, [r"梅斯卡尔"]),
    ("base-spirit", "bourbon", "波本威士忌", False, [r"波本"]),
    ("base-spirit", "rye-whisky", "黑麦威士忌", False, [r"黑麦威士忌"]),
    ("base-spirit", "scotch", "苏格兰威士忌", False, [r"苏格兰威士忌", r"苏威"]),
    ("base-spirit", "irish-whisky", "爱尔兰威士忌", False, [r"爱尔兰威士忌"]),
    ("base-spirit", "cognac", "干邑", False, [r"干邑"]),
    ("base-spirit", "calvados", "苹果白兰地", False, [r"苹果白兰地", r"卡尔瓦多斯"]),
    ("base-spirit", "cachaca", "卡沙萨", False, [r"卡沙萨"]),
    ("base-spirit", "pisco", "皮斯科", False, [r"皮斯科"]),
    ("base-spirit", "sake", "清酒", False, [r"清酒"]),
    ("base-spirit", "aquavit", "阿夸维特", False, [r"阿夸维特"]),

    # --- 2. 利口酒 (Left Row 1) ---
    ("liqueur", "cointreau", "君度", True, [r"君度"]),
    ("liqueur", "coffee-liqueur", "咖啡利口酒", True, [r"咖啡利口酒", r"甘露咖啡", r"咖啡力娇酒"]),
    ("liqueur", "orange-liqueur", "橙皮利口酒", True, [r"橙皮利口酒", r"橙味利口酒", r"白橙皮", r"干橙", r"库拉索", r"柑曼怡", r"君度"]),
    ("liqueur", "amaretto", "杏仁利口酒", True, [r"杏仁利口酒", r"阿玛雷托", r"杏仁力娇酒"]),
    ("liqueur", "maraschino", "黑樱桃利口酒", False, [r"黑樱桃利口酒", r"马拉斯奇诺利口酒", r"樱桃利口酒"]),
    ("liqueur", "campari", "金巴利", False, [r"金巴利"]),
    ("liqueur", "aperol", "阿佩罗", False, [r"阿佩罗"]),
    ("liqueur", "absinthe", "苦艾酒", False, [r"苦艾酒"]),
    ("liqueur", "elderflower-liqueur", "接骨木花利口酒", False, [r"接骨木花利口酒", r"圣日耳曼"]),
    ("liqueur", "chartreuse-green", "绿查特酒", False, [r"绿查特", r"绿色查特"]),
    ("liqueur", "chartreuse-yellow", "黄查特酒", False, [r"黄查特", r"黄色查特"]),
    ("liqueur", "benedictine", "本笃会利口酒", False, [r"本笃会", r"廊酒"]),
    ("liqueur", "cacao-liqueur", "可可利口酒", False, [r"可可利口酒", r"巧克力利口酒"]),
    ("liqueur", "peach-liqueur", "桃子利口酒", False, [r"桃子利口酒", r"蜜桃利口酒", r"水蜜桃利口酒"]),
    ("liqueur", "blue-curacao", "蓝橙利口酒", False, [r"蓝橙", r"蓝柑"]),
    ("liqueur", "apricot-liqueur", "杏子利口酒", False, [r"杏子利口酒", r"杏子白兰地"]),
    ("liqueur", "violet-liqueur", "紫罗兰利口酒", False, [r"紫罗兰利口酒"]),
    ("liqueur", "mint-liqueur", "薄荷利口酒", False, [r"薄荷利口酒"]),
    ("liqueur", "cassis-liqueur", "黑加仑利口酒", False, [r"黑加仑利口酒"]),
    ("liqueur", "cream-liqueur", "奶油利口酒", False, [r"奶油利口酒", r"百利甜"]),
    ("liqueur", "allspice-dram", "多香果利口酒", False, [r"多香果利口酒"]),
    ("liqueur", "grand-marnier", "柑曼怡", False, [r"柑曼怡"]),
    ("liqueur", "fernet", "菲奈特", False, [r"菲奈特"]),
    ("liqueur", "amaro", "阿玛罗", False, [r"阿玛罗", r"西西里苦酒", r"黑山阿玛罗"]),
    ("liqueur", "suze", "龙胆利口酒", False, [r"龙胆", r"苏兹"]),
    ("liqueur", "drambuie", "杜林标", False, [r"杜林标"]),
    ("liqueur", "galliano", "加利安奴", False, [r"加利安奴"]),
    ("liqueur", "strega", "女巫利口酒", False, [r"女巫利口酒"]),
    ("liqueur", "midori", "蜜瓜利口酒", False, [r"蜜瓜利口酒", r"哈密瓜利口酒"]),
    ("liqueur", "coconut-liqueur", "椰子利口酒", False, [r"椰子利口酒", r"马利宝"]),

    # --- 3. 加强葡萄酒 (Left Row 2) ---
    ("fortified-wine", "dry-vermouth", "干味美思", True, [r"干味美思", r"干白味美思", r"不甜味美思"]),
    ("fortified-wine", "sweet-vermouth", "甜味美思", True, [r"甜味美思", r"甜红味美思", r"红味美思"]),
    ("fortified-wine", "sherry", "雪莉酒", True, [r"雪莉"]),
    ("fortified-wine", "port", "波特酒", True, [r"波特酒", r"波特"]),
    ("fortified-wine", "champagne", "香槟", False, [r"香槟"]),
    ("fortified-wine", "prosecco", "普罗塞克", False, [r"普罗塞克"]),
    ("fortified-wine", "sparkling-wine", "起泡酒", False, [r"起泡酒", r"卡瓦", r"汽酒"]),
    ("fortified-wine", "lillet", "利莱酒", False, [r"利莱"]),
    ("fortified-wine", "blanc-vermouth", "白味美思", False, [r"白味美思", r"甜白味美思"]),
    ("fortified-wine", "dubonnet", "杜本内", False, [r"杜本内"]),
    ("fortified-wine", "red-wine", "红葡萄酒", False, [r"红葡萄酒", r"红酒"]),
    ("fortified-wine", "white-wine", "白葡萄酒", False, [r"干白葡萄酒", r"白葡萄酒"]),
    ("fortified-wine", "madeira", "马德拉酒", False, [r"马德拉"]),

    # --- 4. 糖浆 (Middle Row 0) ---
    ("syrup", "simple-syrup", "单糖浆", True, [r"^糖浆$", r"单糖浆", r"细糖浆", r"浓糖浆", r"简糖浆", r"白糖浆", r"蔗糖浆", r"甘蔗糖浆"]),
    ("syrup", "honey-syrup", "蜂蜜糖浆", True, [r"蜂蜜糖浆", r"蜂蜜水"]),
    ("syrup", "grenadine", "石榴糖浆", True, [r"石榴糖浆"]),
    ("syrup", "vanilla-syrup", "香草糖浆", True, [r"香草糖浆"]),
    ("syrup", "orgeat", "杏仁糖浆", False, [r"杏仁糖浆"]),
    ("syrup", "agave-syrup", "龙舌兰糖浆", False, [r"龙舌兰糖浆"]),
    ("syrup", "raspberry-syrup", "覆盆子糖浆", False, [r"覆盆子糖浆", r"树莓糖浆"]),
    ("syrup", "cinnamon-syrup", "肉桂糖浆", False, [r"肉桂糖浆"]),
    ("syrup", "falernum", "法勒南糖浆", False, [r"法勒南"]),
    ("syrup", "passionfruit-syrup", "百香果糖浆", False, [r"百香果糖浆"]),
    ("syrup", "demerara-syrup", "德梅拉拉糖浆", False, [r"德梅拉拉糖浆", r"红糖浆", r"黑糖浆"]),
    ("syrup", "pineapple-syrup", "菠萝糖浆", False, [r"菠萝糖浆"]),
    ("syrup", "ginger-syrup", "姜糖浆", False, [r"姜糖浆", r"生姜糖浆"]),
    ("syrup", "maple-syrup", "枫糖浆", False, [r"枫糖浆"]),
    ("syrup", "elderflower-syrup", "接骨木花糖浆", False, [r"接骨木花糖浆"]),
    ("syrup", "mint-syrup", "薄荷糖浆", False, [r"薄荷糖浆"]),
    ("syrup", "honey", "蜂蜜", False, [r"^蜂蜜$", r"纯蜂蜜", r"野生蜂蜜"]),

    # --- 5. 果汁与酸 (Middle Row 1) ---
    ("juice-acid", "lemon-juice", "柠檬汁", True, [r"柠檬汁"]),
    ("juice-acid", "lime-juice", "青柠汁", True, [r"青柠汁"]),
    ("juice-acid", "orange-juice", "橙汁", True, [r"(?<!血)橙汁"]),
    ("juice-acid", "pineapple-juice", "菠萝汁", True, [r"菠萝汁"]),
    ("juice-acid", "grapefruit-juice", "西柚汁", False, [r"西柚汁", r"葡萄柚汁"]),
    ("juice-acid", "cranberry-juice", "蔓越莓汁", False, [r"蔓越莓汁"]),
    ("juice-acid", "blood-orange-juice", "血橙汁", False, [r"血橙汁"]),
    ("juice-acid", "tomato-juice", "番茄汁", False, [r"番茄汁"]),
    ("juice-acid", "apple-juice", "苹果汁", False, [r"苹果汁", r"苹果西打"]),
    ("juice-acid", "passionfruit-juice", "百香果汁", False, [r"百香果汁", r"百香果泥"]),
    ("juice-acid", "peach-puree", "桃汁与桃泥", False, [r"桃汁", r"桃泥", r"白桃泥"]),
    ("juice-acid", "pomegranate-juice", "石榴汁", False, [r"石榴汁"]),
    ("juice-acid", "yuzu-juice", "柚子汁", False, [r"柚子汁"]),

    # --- 6. 混合饮料 (Middle Row 2) ---
    ("mixer", "tonic-water", "汤力水", True, [r"汤力水"]),
    ("mixer", "soda-water", "苏打水", True, [r"苏打水", r"气泡水", r"起泡水"]),
    ("mixer", "ginger-ale", "姜汁汽水", True, [r"姜汁汽水", r"干姜水"]),
    ("mixer", "cola", "可乐", True, [r"可乐"]),
    ("mixer", "ginger-beer", "姜汁啤酒", False, [r"姜汁啤酒"]),
    ("mixer", "lemon-soda", "柠檬汽水", False, [r"柠檬汽水", r"雪碧", r"七喜", r"青柠汽水"]),
    ("mixer", "espresso", "浓缩咖啡", False, [r"浓缩咖啡", r"热咖啡", r"冷萃咖啡", r"黑咖啡", r"^咖啡$"]),
    ("mixer", "tea", "茶饮", False, [r"红茶", r"绿茶", r"伯爵茶", r"乌龙茶", r"抹茶", r"洋甘菊茶"]),
    ("mixer", "grapefruit-soda", "西柚汽水", False, [r"西柚汽水", r"葡萄柚汽水"]),
    ("mixer", "coconut-water", "椰子水", False, [r"椰子水"]),

    # --- 7. 水果与香草 (Right Row 0) ---
    ("fruit-herb", "mint", "薄荷", True, [r"薄荷(?!利口酒|糖浆|苦精)"]),
    ("fruit-herb", "lime", "青柠", True, [r"青柠(?!汁|汽水|糖浆)"]),
    ("fruit-herb", "orange-peel", "橙皮", True, [r"橙皮(?!利口酒|苦精)"]),
    ("fruit-herb", "olive", "橄榄", True, [r"橄榄"]),
    ("fruit-herb", "cherry", "樱桃", True, [r"樱桃(?!利口酒|白兰地|糖浆|苦精)"]),
    ("fruit-herb", "lemon-peel", "柠檬皮", False, [r"柠檬皮"]),
    ("fruit-herb", "lemon-fruit", "柠檬片与角", False, [r"柠檬片", r"柠檬角", r"柠檬轮", r"^柠檬$", r"脱水柠檬"]),
    ("fruit-herb", "orange-slice", "橙片与角", False, [r"橙片", r"橙角", r"橙轮", r"血橙片", r"脱水橙"]),
    ("fruit-herb", "pineapple-fruit", "菠萝", False, [r"菠萝(?!汁|糖浆)"]),
    ("fruit-herb", "raspberry", "覆盆子", False, [r"覆盆子(?!糖浆|利口酒)", r"树莓(?!糖浆)"]),
    ("fruit-herb", "strawberry", "草莓", False, [r"草莓(?!糖浆|利口酒)"]),
    ("fruit-herb", "cucumber", "黄瓜", False, [r"黄瓜"]),
    ("fruit-herb", "basil", "罗勒", False, [r"罗勒"]),
    ("fruit-herb", "blackberry", "黑莓", False, [r"黑莓(?!利口酒|糖浆)"]),
    ("fruit-herb", "grapefruit-peel", "西柚皮与片", False, [r"西柚(?!汁|汽水|苦精)", r"葡萄柚(?!汁|汽水)"]),
    ("fruit-herb", "apple-slice", "苹果", False, [r"苹果(?!白兰地|汁|西打|利口酒|糖浆)"]),
    ("fruit-herb", "rosemary", "迷迭香", False, [r"迷迭香"]),
    ("fruit-herb", "thyme", "百里香", False, [r"百里香"]),
    ("fruit-herb", "ginger-root", "生姜", False, [r"生姜(?!糖浆)", r"姜片", r"鲜姜", r"糖姜"]),
    ("fruit-herb", "celery", "芹菜", False, [r"芹菜(?!苦精|盐)"]),
    ("fruit-herb", "banana", "香蕉", False, [r"香蕉(?!利口酒)"]),

    # --- 8. 其他 (Right Row 1) ---
    ("other", "egg-white", "蛋清", True, [r"蛋清", r"蛋白", r"鹰嘴豆水"]),
    ("other", "cream", "奶油", True, [r"(?<!椰子)(?<!椰)(?<!冰淇淋)奶油(?!利口酒)"]),
    ("other", "milk", "牛奶", True, [r"牛奶", r"鲜奶", r"炼乳"]),
    ("other", "salt", "盐", True, [r"盐"]),
    ("other", "spices", "香料", True, [r"肉豆蔻", r"肉桂(?!糖浆)", r"丁香", r"八角", r"豆蔻", r"胡椒", r"辣椒", r"香草荚", r"多香果(?!利口酒)"]),
    ("other", "nutmeg", "肉豆蔻", False, [r"肉豆蔻"]),
    ("other", "whole-egg", "全蛋与蛋黄", False, [r"全蛋", r"蛋黄", r"鸡蛋"]),
    ("other", "coconut-cream", "椰浆与椰奶", False, [r"椰浆", r"椰奶", r"椰子奶油"]),
    ("other", "cocoa-chocolate", "可可与巧克力", False, [r"可可粉", r"巧克力(?!利口酒|苦精)"]),
    ("other", "cinnamon", "肉桂", False, [r"肉桂(?!糖浆)"]),
    ("other", "sugar", "砂糖与方糖", False, [r"砂糖", r"方糖", r"白糖", r"糖边", r"红糖", r"绵白糖", r"蔗糖(?!浆)"]),
    ("other", "coffee-bean", "咖啡豆", False, [r"咖啡豆"]),
    ("other", "savory-sauce", "辣酱与伍斯特沙司", False, [r"伍斯特", r"塔巴斯科", r"辣酱", r"辣根"]),

    # --- 9. 苦精 (Right Row 2) ---
    ("bitters", "angostura-bitters", "安高天娜苦精", True, [r"安高天娜", r"安格式", r"安格斯特拉", r"安格仕", r"安古斯图拉"]),
    ("bitters", "orange-bitters", "橙味苦精", True, [r"橙味苦精", r"橙皮苦精", r"橙子苦精", r"柑橘苦精"]),
    ("bitters", "aromatic-bitters", "芳香苦精", False, [r"芳香苦精"]),
    ("bitters", "peychauds-bitters", "佩肖苦精", False, [r"佩肖苦精", r"佩乔德"]),
    ("bitters", "chocolate-bitters", "巧克力苦精", False, [r"巧克力苦精", r"可可苦精"]),
    ("bitters", "celery-bitters", "芹菜苦精", False, [r"芹菜苦精"]),
    ("bitters", "grapefruit-bitters", "西柚苦精", False, [r"西柚苦精", r"葡萄柚苦精"]),
    ("bitters", "peach-bitters", "桃味苦精", False, [r"桃味苦精", r"水蜜桃苦精"]),
    ("bitters", "walnut-bitters", "核桃苦精", False, [r"核桃苦精", r"黑核桃苦精"]),
]


def build_ingredients_index(cocktails: list[dict[str, Any]]) -> dict[str, Any]:
    print("[C] Building 9-category real ingredients filter index...")
    compiled_rules = [
        (cat_id, item_id, label, featured, [re.compile(p) for p in patterns])
        for cat_id, item_id, label, featured, patterns in INGREDIENT_RULES
    ]

    matches: dict[str, set[str]] = defaultdict(set)

    for c in cocktails:
        cid = c["id"]
        names = [
            (x.get("name") or "").strip()
            for x in (c.get("ingredients") or []) + (c.get("garnish") or [])
            if (x.get("name") or "").strip()
        ]
        for _, item_id, _, _, regexes in compiled_rules:
            if any(rx.search(nm) for nm in names for rx in regexes):
                matches[item_id].add(cid)

    # Sort cocktail IDs in canonical `no` order
    order_map = {c["id"]: i for i, c in enumerate(cocktails)}

    categories_out: list[dict[str, Any]] = []
    total_items = 0
    for cat in CATEGORY_DEFS:
        cat_items: list[dict[str, Any]] = []
        for cat_id, item_id, label, featured, _ in INGREDIENT_RULES:
            if cat_id != cat["id"]:
                continue
            cids = sorted(matches.get(item_id, set()), key=lambda x: order_map[x])
            if not cids:
                if featured:
                    raise ValueError(f"Featured ingredient '{label}' ({item_id}) has 0 matches!")
                continue
            cat_items.append(
                {
                    "id": item_id,
                    "label": label,
                    "featured": featured,
                    "cocktailIds": cids,
                    "count": len(cids),
                }
            )
        # Keep featured items in AB5 design order first, then expandable items sorted by count desc
        featured_items = [x for x in cat_items if x["featured"]]
        extra_items = sorted([x for x in cat_items if not x["featured"]], key=lambda x: (-x["count"], x["label"]))
        ordered_items = featured_items + extra_items
        total_items += len(ordered_items)
        categories_out.append(
            {
                "id": cat["id"],
                "label": cat["label"],
                "column": cat["column"],
                "row": cat["row"],
                "items": ordered_items,
            }
        )

    payload = {
        "totalCocktails": len(cocktails),
        "categories": categories_out,
    }
    size = write_json(KB_DIR / "ingredients-index.json", payload, compact=True)
    print(
        f"    Wrote public/kb/ingredients-index.json ({size / 1024:.1f} KB, "
        f"{len(categories_out)} categories, {total_items} real ingredients)"
    )
    return payload


# ---------------------------------------------------------------------------
# D. Hero 5 Drinks 3D Sequence Frames (40 frames each, poster < 100 KB total)
# ---------------------------------------------------------------------------
HERO_SPEC = [
    {"id": "gin-tonic", "studioKey": "gin-tonic", "gridTrack": "14.6%"},
    {"id": "negroni", "studioKey": "negroni", "gridTrack": "14%"},
    {"id": "cosmopolitan", "studioKey": "cosmopolitan", "gridTrack": "16%"},
    {"id": "mojito", "studioKey": "mojito", "gridTrack": "15.6%"},
    {"id": "aperol-spritz", "studioKey": "aperol-spritz", "gridTrack": "13.6%"},
]


def _load_studio_dict() -> dict[str, str]:
    for html_path in (SRC_PREVIEW_HTML, SRC_CODEX_HTML):
        if not html_path.exists():
            continue
        html = html_path.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"window\.studio\s*=\s*(\{.*?\})\s*;?\s*</script>", html, re.S)
        if m:
            return json.loads(m.group(1))
    raise FileNotFoundError("Could not locate window.studio frames in preview HTML sources")


def build_hero_frames(cocktails: list[dict[str, Any]], force: bool) -> list[dict[str, Any]]:
    print("[D] Extracting 5 hero 3D drink sequences (40 frames each)...")
    by_id = {c["id"]: c for c in cocktails}
    studio = _load_studio_dict()

    # Target height 420px gives razor-sharp ~2.7x retina clarity for ~155px display height
    # and keeps 5 poster frame-00.webp combined well under 100 KB.
    target_h = 420
    webp_q = 76

    tasks: list[tuple[str, int, str, Path]] = []
    for spec in HERO_SPEC:
        cid = spec["id"]
        if cid not in by_id:
            raise KeyError(f"Hero drink id '{cid}' not found in cocktails.json")
        out_dir = KB_HERO_DIR / cid
        out_dir.mkdir(parents=True, exist_ok=True)
        for f_out in range(40):
            f_src = f_out * 3
            key = f"./images/studio/{spec['studioKey']}/{f_src}.webp"
            if key not in studio:
                raise KeyError(f"Missing studio frame key: {key}")
            out_path = out_dir / f"frame-{f_out:02d}.webp"
            tasks.append((cid, f_out, studio[key], out_path))

    def _encode_frame(uri: str, out_path: Path) -> tuple[int, int]:
        if not force and out_path.exists():
            with Image.open(out_path) as existing:
                return existing.size
        raw = base64.b64decode(uri.split(",", 1)[1])
        with Image.open(io.BytesIO(raw)) as im:
            im = im.convert("RGB")
            w, h = im.size
            new_h = target_h
            new_w = max(1, round(w * (new_h / h)))
            resized = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
            resized.save(out_path, "WEBP", quality=webp_q, method=5)
            return new_w, new_h

    dims_by_id: dict[str, tuple[int, int]] = {}
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=min(12, (os.cpu_count() or 4) * 2)) as pool:
        futs = {pool.submit(_encode_frame, uri, out_path): (cid, f_out) for cid, f_out, uri, out_path in tasks}
        for fut in as_completed(futs):
            cid, f_out = futs[fut]
            w, h = fut.result()
            if f_out == 0:
                dims_by_id[cid] = (w, h)

    poster_total = sum((KB_HERO_DIR / spec["id"] / "frame-00.webp").stat().st_size for spec in HERO_SPEC)
    if poster_total >= 100 * 1024:
        raise RuntimeError(f"Hero 5 poster frames total {poster_total} bytes >= 100 KB budget!")

    hero_out: list[dict[str, Any]] = []
    for order, spec in enumerate(HERO_SPEC):
        cid = spec["id"]
        c = by_id[cid]
        w, h = dims_by_id[cid]
        frames = [f"/kb/hero/{cid}/frame-{i:02d}.webp" for i in range(40)]
        hero_out.append(
            {
                "id": cid,
                "no": c["no"],
                "order": order,
                "nameZh": c["nameZh"],
                "nameEn": c["nameEn"],
                "nameJa": c["nameJp"],
                "frameCount": 40,
                "poster": frames[0],
                "frames": frames,
                "width": w,
                "height": h,
                "gridTrack": spec["gridTrack"],
            }
        )

    write_json(KB_DIR / "hero-drinks.json", hero_out, compact=False)
    total_hero_bytes = sum(p.stat().st_size for p in KB_HERO_DIR.rglob("*.webp"))
    dt = time.perf_counter() - t0
    print(
        f"    Hero 3D frames ready: 5x40=200 frames in {dt:.1f}s "
        f"(5 posters={poster_total / 1024:.1f} KB, all 200={total_hero_bytes / 1024 / 1024:.2f} MB)"
    )
    return hero_out


# ---------------------------------------------------------------------------
# E. 21 Glassware Knowledge Base + Custom Brand Wordmark SVG from AI master
# ---------------------------------------------------------------------------
GLASSWARE_IDS = [
    "martini-glass",
    "coupe-glass",
    "nick-and-nora",
    "margarita-glass",
    "old-fashioned-glass",
    "highball-glass",
    "collins-glass",
    "zombie-glass",
    "copa-de-balon",
    "hurricane-glass",
    "champagne-flute",
    "snifter",
    "copper-mug",
    "julep-cup",
    "tiki-mug",
    "irish-coffee-glass",
    "shot-glass",
    "double-old-fashioned",
    "glencairn-glass",
    "copita-glass",
    "cordial-glass",
]

# Verified mappings from representative drink mentions on AI AB13-33 to real cocktails.json IDs
GLASSWARE_REP_IDS: dict[str, list[str]] = {
    "martini-glass": ["dry-martini", "cosmopolitan"],
    "coupe-glass": ["daiquiri", "paper-plane"],
    "nick-and-nora": ["manhattan", "gimlet"],
    "margarita-glass": ["margarita"],
    "old-fashioned-glass": ["old-fashioned", "negroni", "godfather"],
    "highball-glass": ["whisky-highball", "cuba-libre", "gin-tonic"],
    "collins-glass": ["tom-collins", "gin-fizz"],
    "zombie-glass": ["zombie"],
    "copa-de-balon": ["gin-tonic", "aperol-spritz"],
    "hurricane-glass": ["hurricane", "blue-hawaii", "pina-colada"],
    "champagne-flute": ["french-75", "mimosa"],
    "snifter": ["alexander", "sidecar"],
    "copper-mug": ["moscow-mule"],
    "julep-cup": ["mint-julep"],
    "tiki-mug": ["mai-tai"],
    "irish-coffee-glass": ["irish-coffee"],
    "shot-glass": ["b-52", "kamikaze"],
    "double-old-fashioned": ["old-fashioned", "negroni"],
    "glencairn-glass": [],
    "copita-glass": [],
    "cordial-glass": [],
}

GLASSWARE_TYPICAL_CAPACITIES: dict[str, str] = {
    "martini-glass": "120–180 ml",
    "coupe-glass": "150–210 ml",
    "nick-and-nora": "130–160 ml",
    "margarita-glass": "240–350 ml",
    "old-fashioned-glass": "180–270 ml",
    "highball-glass": "240–350 ml",
    "collins-glass": "300–410 ml",
    "zombie-glass": "360–470 ml",
    "copa-de-balon": "550–700 ml",
    "hurricane-glass": "400–600 ml",
    "champagne-flute": "150–210 ml",
    "snifter": "240–480 ml",
    "copper-mug": "350–470 ml",
    "julep-cup": "300–360 ml",
    "tiki-mug": "350–500 ml",
    "irish-coffee-glass": "240–300 ml",
    "shot-glass": "30–60 ml",
    "double-old-fashioned": "300–420 ml",
    "glencairn-glass": "175–190 ml",
    "copita-glass": "120–160 ml",
    "cordial-glass": "60–90 ml",
}


def _parse_glassware_page_text(raw_text: str, index_1: int) -> dict[str, Any]:
    """Parse the detail card section (starting at #01..#21) from AI pages 13..33."""
    tag = f"#{index_1:02d}"
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]

    # Find the #NN marker line; the 3 lines right above it are En / Ja / Zh En + Ja
    idx_tag = lines.index(tag)
    # On pages 13..33:
    # lines[idx_tag - 4] = En
    # lines[idx_tag - 3] = Ja
    # lines[idx_tag - 2] = "<nameZh> <nameEn>"
    # lines[idx_tag - 1] = Ja
    name_en = lines[idx_tag - 4]
    name_ja = lines[idx_tag - 3]
    combined = lines[idx_tag - 2]
    if combined.endswith(name_en):
        name_zh = combined[: -len(name_en)].strip()
    else:
        name_zh = combined.split(" ")[0].strip()

    rest = lines[idx_tag + 1 :]
    category = ""
    alias: str | None = None
    capacity: str | None = None
    desc_parts: list[str] = []
    rep_text = ""
    disclaimer = ""

    mode = "meta"
    for ln in rest:
        if ln.startswith("以上杯型的形态"):
            disclaimer = ln
            continue
        if ln.startswith("GLASSWARE 类型"):
            category = ln.replace("GLASSWARE 类型", "").strip()
            continue
        if ln.startswith("别名"):
            alias = ln.replace("别名", "").strip()
            continue
        if ln.startswith("常见容量"):
            capacity = ln.replace("常见容量", "").strip()
            continue
        if ln.startswith("FORM & USE"):
            mode = "desc"
            after = ln.replace("FORM & USE", "").strip()
            if after:
                desc_parts.append(after)
            continue
        if ln.startswith("REPRESENTATIVE DRINKS"):
            mode = "rep"
            continue
        if mode == "desc":
            desc_parts.append(ln)
        elif mode == "rep":
            if ln.startswith("代表酒款："):
                rep_text = ln.replace("代表酒款：", "").strip()
            else:
                rep_text += ln

    return {
        "no": tag,
        "index": index_1,
        "category": category,
        "nameZh": name_zh,
        "nameEn": name_en,
        "nameJa": name_ja,
        "alias": alias,
        "capacity": capacity,
        "description": "".join(desc_parts),
        "representativeDrinksText": rep_text,
        "disclaimer": disclaimer,
    }


def _extract_glassware_crop(page: Any) -> Image.Image:
    """Use exact PDF clip rect + CTM from AI pages 13..33 to crop each glass cleanly."""
    stream = page.get_contents().get_data().decode("latin1", errors="ignore")
    # Locate the last image placement pair: `<cx> <cy> <cw> <ch> re` followed by `<sx> 0 0 <sy> <tx> <ty> cm` and `/ImN Do`
    pairs = re.findall(
        r"([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s+re[\s\S]{0,120}?"
        r"([-0-9.]+)\s+0\s+0\s+([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s+cm\s*/(Im\d+)\s+Do",
        stream,
    )
    if not pairs:
        raise RuntimeError("Failed to find image clip/CTM transform in AI glassware page")
    cx, cy, cw, ch, sx, sy, tx, ty, im_name = pairs[-1]
    cx, cy, cw, ch = float(cx), float(cy), float(cw), float(ch)
    sx, sy, tx, ty = float(sx), float(sy), float(tx), float(ty)

    target_img = None
    for im in page.images:
        if im.name.startswith(im_name + ".") or im.name == im_name:
            target_img = im
            break
    if target_img is None:
        target_img = list(page.images)[-1]

    pil = Image.open(io.BytesIO(target_img.data)).convert("RGB")
    W, H = pil.size

    u0 = max(0.0, min(1.0, (cx - tx) / sx))
    u1 = max(0.0, min(1.0, (cx + cw - tx) / sx))
    v0 = max(0.0, min(1.0, 1.0 - (cy + ch - ty) / sy))
    v1 = max(0.0, min(1.0, 1.0 - (cy - ty) / sy))

    crop = pil.crop((int(round(u0 * W)), int(round(v0 * H)), int(round(u1 * W)), int(round(v1 * H))))

    # Trim pure-white border around glass object to get clean centered + bottom-aligned square card
    gray = crop.convert("L")
    # Pixels darker than 248 belong to the glass/shadow
    mask = gray.point(lambda p: 255 if p < 248 else 0)
    bbox = mask.getbbox()
    if bbox:
        pad = 6
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(crop.width, bbox[2] + pad)
        y1 = min(crop.height, bbox[3] + pad)
        crop = crop.crop((x0, y0, x1, y1))

    # Place centered horizontally, aligned cleanly to a uniform baseline on a 640x640 pure-white canvas
    canvas_size = 640
    max_content = 520
    scale = min(max_content / crop.width, max_content / crop.height)
    nw = max(1, int(round(crop.width * scale)))
    nh = max(1, int(round(crop.height * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGB", (canvas_size, canvas_size), (255, 255, 255))
    ox = (canvas_size - nw) // 2
    # Bottom baseline at y = 580 (leaving 60px clean bottom breathing room)
    oy = max(40, (canvas_size - 60) - nh)
    canvas.paste(resized, (ox, oy))
    return canvas


def extract_brand_wordmark(reader: PdfReader) -> dict[str, Any]:
    """Extract pixel-identical vector SVG of the custom 'cocktail index' wordmark from AI Page 1 /Fm0."""
    print("[E2] Extracting custom brand wordmark SVG from Cocktail-Index-Home.ai...")
    p1 = reader.pages[0]
    fm0 = p1["/Resources"]["/XObject"]["/Fm0"].get_object()
    stream = fm0.get_data().decode("latin1", errors="ignore")

    # Parse color, font size, tracking, and TJ tokens
    rg_m = re.search(r"([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+rg", stream)
    if rg_m:
        r, g, b = (int(round(float(rg_m.group(i)) * 255)) for i in (1, 2, 3))
        color_hex = f"#{r:02x}{g:02x}{b:02x}"
    else:
        color_hex = "#1f2937"

    tc_m = re.search(r"([-0-9.]+)\s+Tc", stream)
    tc_pt = float(tc_m.group(1)) if tc_m else 0.39
    tm_m = re.search(r"([0-9.]+)\s+0\s+0\s+([0-9.]+)\s+[-0-9.]+\s+[-0-9.]+\s+Tm", stream)
    font_size = float(tm_m.group(1)) if tm_m else 44.4482
    tj_m = re.search(r"\[(.*?)\]\s*TJ", stream, re.S)
    if not tj_m:
        raise RuntimeError("Could not parse TJ array from /Fm0 wordmark")

    # Load embedded TrueType subset (KyivRegion-Regular)
    fdict = fm0["/Resources"]["/Font"]["/C2_0"].get_object()
    desc = fdict["/DescendantFonts"][0].get_object()
    fd = desc["/FontDescriptor"].get_object()
    font_name = str(fd.get("/FontName", "KyivRegion-Regular")).split("+")[-1]
    ff2 = fd["/FontFile2"].get_object().get_data()
    tt = TTFont(io.BytesIO(ff2))
    upem = tt["head"].unitsPerEm
    hmtx = tt["hmtx"]
    glyph_set = tt.getGlyphSet()
    glyph_order = tt.getGlyphOrder()

    # Tokenize TJ array into hex strings and numeric kerning adjustments (in thousandths of em)
    raw_tokens = re.findall(r"<([0-9A-Fa-f]+)>|([-0-9.]+)", tj_m.group(1))

    cursor_x = 0.0  # in font design units (upem)
    tc_units = tc_pt * upem  # PDF Tc is in unscaled text space units before Tm scaling (wait: Tc=0.39 in 1 Tf -> 0.39 em!)
    # Verify: BBox width is 976.538 - 465.387 = 511.151 pt, font_size = 44.4482 pt -> 11.50 em across 14 glyphs!
    # Yes! With 1 Tf and Tm = 44.4482, 0.39 Tc adds 0.39 em (= 0.39 * upem design units) after each character!

    paths: list[str] = []
    min_x, min_y, max_x, max_y = float("inf"), float("inf"), float("-inf"), float("-inf")

    for hex_str, num_str in raw_tokens:
        if num_str:
            # PDF TJ number subtracts (num / 1000) em from advance
            cursor_x -= (float(num_str) / 1000.0) * upem
            continue
        for i in range(0, len(hex_str), 4):
            gid = int(hex_str[i : i + 4], 16)
            gname = glyph_order[gid]
            adv, _ = hmtx[gname]

            bpen = BoundsPen(glyph_set)
            glyph_set[gname].draw(bpen)
            if bpen.bounds is not None:
                gx0, gy0, gx1, gy1 = bpen.bounds
                min_x = min(min_x, cursor_x + gx0)
                max_x = max(max_x, cursor_x + gx1)
                # Flip Y for SVG (SVG y = -font_y)
                min_y = min(min_y, -gy1)
                max_y = max(max_y, -gy0)

                spen = SVGPathPen(glyph_set)
                glyph_set[gname].draw(spen)
                d_str = spen.getCommands()
                if d_str:
                    paths.append(f'<path transform="translate({cursor_x:.2f},0) scale(1,-1)" d="{d_str}" />')

            cursor_x += adv + tc_units

    pad = upem * 0.04
    vb_x = min_x - pad
    vb_y = min_y - pad
    vb_w = (max_x - min_x) + 2 * pad
    vb_h = (max_y - min_y) + 2 * pad

    scale_to_pt = font_size / upem
    width_pt = round((max_x - min_x) * scale_to_pt, 2)
    height_pt = round((max_y - min_y) * scale_to_pt, 2)
    view_box = f"{vb_x:.2f} {vb_y:.2f} {vb_w:.2f} {vb_h:.2f}"

    svg_content = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}" '
        f'width="{width_pt}" height="{height_pt}" fill="{color_hex}" '
        f'role="img" aria-label="cocktail index">\n'
        f'  <g>\n'
        + "\n".join(f"    {p}" for p in paths)
        + "\n  </g>\n</svg>\n"
    )
    svg_path = KB_DIR / "brand-wordmark.svg"
    svg_path.write_text(svg_content, encoding="utf-8")

    brand_meta = {
        "wordmarkSvg": "/kb/brand-wordmark.svg",
        "fontName": font_name,
        "fontSizePt": round(font_size, 4),
        "trackingEm": tc_pt,
        "color": color_hex,
        "viewBox": view_box,
        "width": width_pt,
        "height": height_pt,
        "navWordmark": {
            "text": "cocktail index",
            "fontFamily": "Zen Kaku Gothic New",
            "desktopSizePx": 19,
            "desktopTrackingEm": 0.39,
            "mobileSizePx": 15,
            "mobileTrackingEm": 0.24,
            "color": "#5d5c5c",
        },
    }
    write_json(KB_DIR / "brand-meta.json", brand_meta, compact=False)
    print(f"    Wrote brand-wordmark.svg ({svg_path.stat().st_size} B, {width_pt}x{height_pt}pt, font={font_name})")
    return brand_meta


def build_glassware_and_brand(cocktails: list[dict[str, Any]], force: bool) -> dict[str, Any]:
    print("[E] Extracting 21 glassware entries + WebP images from Cocktail-Index-Home.ai...")
    valid_ids = {c["id"] for c in cocktails}
    reader = PdfReader(str(SRC_AI_FILE))

    KB_GLASS_DIR.mkdir(parents=True, exist_ok=True)
    glass_items: list[dict[str, Any]] = []
    disclaimer = ""

    for idx in range(21):
        page = reader.pages[12 + idx]
        glass_id = GLASSWARE_IDS[idx]
        parsed = _parse_glassware_page_text(page.extract_text() or "", idx + 1)
        if parsed["disclaimer"]:
            disclaimer = parsed["disclaimer"]

        rep_ids = GLASSWARE_REP_IDS.get(glass_id, [])
        for rid in rep_ids:
            if rid not in valid_ids:
                raise KeyError(f"Glassware {glass_id} references unknown cocktail id: {rid}")

        out_webp = KB_GLASS_DIR / f"{glass_id}.webp"
        if force or not out_webp.exists():
            im = _extract_glassware_crop(page)
            im.save(out_webp, "WEBP", quality=86, method=5)

        glass_items.append(
            {
                "id": glass_id,
                "no": parsed["no"],
                "index": parsed["index"],
                "category": parsed["category"],
                "nameZh": parsed["nameZh"],
                "nameEn": parsed["nameEn"],
                "nameJa": parsed["nameJa"],
                "alias": parsed["alias"],
                "capacity": parsed["capacity"] or GLASSWARE_TYPICAL_CAPACITIES.get(glass_id),
                "description": parsed["description"],
                "representativeDrinksText": parsed["representativeDrinksText"],
                "representativeCocktailIds": rep_ids,
                "image": f"/kb/glassware/{glass_id}.webp",
            }
        )

    payload = {
        "disclaimer": disclaimer
        or "以上杯型的形态与常见用途参考了 Difford's Guide、European Bartender School 及玻璃器皿制造商的分类资料；实际酒款并没有唯一指定的杯型。",
        "items": glass_items,
    }
    size = write_json(KB_DIR / "glassware.json", payload, compact=False)
    total_img = sum(p.stat().st_size for p in KB_GLASS_DIR.glob("*.webp"))
    print(f"    Wrote public/kb/glassware.json ({size / 1024:.1f} KB, 21 items, images={total_img / 1024:.1f} KB)")

    extract_brand_wordmark(reader)
    return payload


# ---------------------------------------------------------------------------
# F. Offline Self-Hosted Subsetted WOFF2 Fonts
# ---------------------------------------------------------------------------
UI_COPY_CORPUS = """
cocktail index COCKTAIL INDEX Glassware Index
鸡尾酒博物馆 鸡尾酒图鉴 图鉴 关于图鉴 关于我们 首页 探索 杯型图鉴 经典杯型 全部酒款
按基酒 按原料找酒 按原料筛选 全部 经典酒款 清爽低度 随机一杯 每日推荐 换一杯
搜酒名或原料 搜索 支持搜索 中文 English 日本語 清空搜索 查看全部 返回顶部 返回 关闭 展开 收起 更多
没有找到匹配的鸡尾酒 尝试更换关键词或清空筛选条件
配方 原料 装饰 调制方法 风味 风味图谱 品鉴笔记 历史故事 来源 衍生酒款 更多同系列酒款 经典母款 相关推荐
酸 甜 苦 辛 咸 烈 酸度 甜度 苦度 辛辣 咸鲜 酒感 酒精感 度数
INGREDIENTS GARNISH METHOD TASTING NOTES FLAVOR STORY SOURCE VARIATIONS GLASSWARE FORM & USE REPRESENTATIVE DRINKS
基酒 利口酒 加强葡萄酒 糖浆 果汁与酸 混合饮料 水果与香草 其他 苦精 别名 常见容量 类型 代表酒款
从一杯酒开始。 It begins with a cocktail.
Cocktail Index 是一份持续更新的数字鸡尾酒图鉴。查阅经典配方，读一杯酒的故事，或用手边的原料，发现新的组合。
你好，我是小默。 Hi, I'm Xiaomo.
我是一名专注于品牌视觉与数字设计的设计师，也是 Cocktail Index 的独立创作者。我想用设计，把藏在酒谱里的风味与故事呈现出来。
让设计走进你的酒馆。 Designed for your bar. Let's work together.
如果你喜欢图鉴里的酒图和酒卡，我也可以为你的酒馆做这些。
视觉素材与商业授权 可按单杯或系列授权高清酒图，用于酒单、海报、社交媒体与品牌展示。
酒单与视觉设计 联名与内容合作 联系方式 邮箱 微信 小红书 复制 分享 收藏 已复制
第页共款项条个杯点击拖动旋转360° 轻触查看详情 加载中 知识库加载失败 统一知识库与前端工程底座已就绪
0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz
!"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~
，。、；：？！“”‘’（）【】《》「」『』—–…·•・°℃％＋－×÷＝≈±←→↑↓↗↘✓✕★☆
"""


def _find_font_file(filename: str) -> Path:
    for d in SRC_FONT_DIRS:
        p = d / filename
        if p.exists():
            return p
    raise FileNotFoundError(f"Font file not found in system font directories: {filename}")


def _subset_font(src_ttf: Path, dst_woff2: Path, unicodes: set[int]) -> int:
    dst_woff2.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(str(src_ttf))
    opts = Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "ccmp", "locl"]
    opts.hinting = False
    opts.desubroutinize = True
    subsetter = Subsetter(options=opts)
    subsetter.populate(unicodes=sorted(unicodes))
    subsetter.subset(font)
    font.save(str(dst_woff2))
    font.close()
    return dst_woff2.stat().st_size


def build_subset_fonts(
    cocktails: list[dict[str, Any]],
    glassware: dict[str, Any],
    ingredients: dict[str, Any],
) -> dict[str, Any]:
    print("[F] Building offline self-hosted subsetted WOFF2 fonts...")

    # Collect EVERY unique character across all 1,215 cocktails + 21 glassware + ingredients + UI copy
    corpus_chunks = [
        UI_COPY_CORPUS,
        json.dumps(cocktails, ensure_ascii=False),
        json.dumps(glassware, ensure_ascii=False),
        json.dumps(ingredients, ensure_ascii=False),
    ]
    all_chars = set("".join(corpus_chunks))
    # Always include full Basic Latin printable range + Latin-1 Supplement + common CJK punctuation
    misans_unicodes: set[int] = {ord(ch) for ch in all_chars if ord(ch) >= 0x20}
    misans_unicodes.update(range(0x0020, 0x007F))
    misans_unicodes.update(range(0x00A0, 0x0100))

    # Zen Kaku Gothic New: Latin + digits + punctuation + Hiragana + Katakana + Japanese characters in nameJp & glassware
    zen_unicodes: set[int] = set()
    zen_unicodes.update(range(0x0020, 0x007F))  # Basic Latin
    zen_unicodes.update(range(0x00A0, 0x0100))  # Latin-1 Supplement
    zen_unicodes.update(range(0x2000, 0x2070))  # General Punctuation
    zen_unicodes.update(range(0x3000, 0x3040))  # CJK Symbols & Punctuation (・、「」 etc.)
    zen_unicodes.update(range(0x3040, 0x30A0))  # Hiragana
    zen_unicodes.update(range(0x30A0, 0x3100))  # Katakana
    zen_unicodes.update(range(0xFF01, 0xFF65))  # Fullwidth ASCII/punct
    # Include all exact characters used in Japanese titles (including occasional Kanji like 銅製)
    for c in cocktails:
        for ch in c.get("nameJp", "") + c.get("nameEn", ""):
            if ord(ch) >= 0x20:
                zen_unicodes.add(ord(ch))
    for g in glassware["items"]:
        for ch in g.get("nameJa", "") + g.get("nameEn", ""):
            if ord(ch) >= 0x20:
                zen_unicodes.add(ord(ch))
    for ch in "日本語":
        zen_unicodes.add(ord(ch))

    font_jobs = [
        ("MiSans-Light.ttf", "MiSans-Light.woff2", misans_unicodes),
        ("MiSans-Regular.ttf", "MiSans-Regular.woff2", misans_unicodes),
        ("MiSans-Medium.ttf", "MiSans-Medium.woff2", misans_unicodes),
        ("ZenKakuGothicNew-Light.ttf", "ZenKakuGothicNew-Light.woff2", zen_unicodes),
        ("ZenKakuGothicNew-Regular.ttf", "ZenKakuGothicNew-Regular.woff2", zen_unicodes),
        ("ZenKakuGothicNew-Medium.ttf", "ZenKakuGothicNew-Medium.woff2", zen_unicodes),
    ]

    report: dict[str, Any] = {
        "misansUniqueChars": len(misans_unicodes),
        "zenUniqueChars": len(zen_unicodes),
        "files": {},
    }

    for src_name, dst_name, unicodes in font_jobs:
        src_path = _find_font_file(src_name)
        dst_path = FONTS_OUT_DIR / dst_name
        sz = _subset_font(src_path, dst_path, unicodes)
        report["files"][dst_name] = {
            "sourceBytes": src_path.stat().st_size,
            "subsetBytes": sz,
            "unicodeCount": len(unicodes),
        }
        print(
            f"    {dst_name}: {sz / 1024:.1f} KB "
            f"(from {src_path.stat().st_size / 1024 / 1024:.2f} MB, {len(unicodes)} codepoints)"
        )

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Cocktail Index unified knowledge base.")
    parser.add_argument("--force", action="store_true", help="Force re-encoding of all WebP assets")
    parser.add_argument("--skip-images", action="store_true", help="Skip 1,215 cocktail WebP encoding")
    args = parser.parse_args()

    t_start = time.perf_counter()
    print(f"=== Cocktail Index Unified KB Pipeline ===\nProject Root: {PROJECT_ROOT}")

    cocktails = build_cocktails_and_images(force=args.force, skip_images=args.skip_images)
    build_search_index(cocktails)
    ingredients = build_ingredients_index(cocktails)
    build_hero_frames(cocktails, force=args.force)
    glassware = build_glassware_and_brand(cocktails, force=args.force)
    build_subset_fonts(cocktails, glassware, ingredients)

    elapsed = time.perf_counter() - t_start
    print(f"=== Pipeline completed cleanly in {elapsed:.1f}s ===")


if __name__ == "__main__":
    main()
