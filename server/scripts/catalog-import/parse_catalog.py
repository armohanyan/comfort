"""
Parse "Comfort каталог и характеристики.xlsx" into one JSON overview used by the
local catalog seeder (server/seeders/20261210120000-comfort-catalog.js).

Usage (from the repo root):
    python -X utf8 server/scripts/catalog-import/parse_catalog.py "<path to xlsx>"

Writes:
    server/data/catalog-import/comfort-catalog.json   overview + everything the seeder needs
    server/uploads/catalog-import/specs/*.webp        spec images embedded in the workbook
    server/uploads/catalog-import/categories/*        category photos (placeholder product images)
"""

from __future__ import annotations

import io
import json
import re
import sys
import urllib.parse
import urllib.request
from collections import OrderedDict, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SERVER = ROOT / "server"
OUT_JSON = SERVER / "data" / "catalog-import" / "comfort-catalog.json"
UPLOADS = SERVER / "uploads" / "catalog-import"
LIVE = "https://new.comfort.am"

LANG_COLUMNS = {6: "am", 7: "ru", 8: "en"}  # image columns in the "Каталог" sheet
MAX_IMAGE_SIDE = 1600

# Top-level Excel category (RU) -> top category slug on the live site.
TOP_CATEGORY = {
    "Изоляторы": "insulators",
    "Панели": "pannels",
    "Трубы и фитинги": "pipes-and-fittings",
    "Кромки": "ribbons",
    "Плинтусы": "skirting-boards",
    "Подвесные потолки": "suspended-ceilings",
    "Подоконники": "windowsill",
}
ACCESSORIES = "Аксессуары для оформления интерьера"
# Top-level category the interior accessories are imported into (created if missing).
ACCESSORY_CATEGORY = {
    "slug": "interior-accessories",
    "name": {"am": "Ինտերիերի աքսեսուարներ", "ru": "Аксессуары для оформления интерьера", "en": "Interior accessories"},
    "description": {"am": "", "ru": "", "en": ""},
}

# Product № -> live subcategory slug. Assumptions are listed in ASSUMED_SUBCATEGORY.
SUBCATEGORY = {
    1: "insulators-heat-and-sound-insulation-made-of-polyethylene",
    2: "insulators-heat-and-sound-insulation-made-of-polyethylene",
    **{n: "insulators-insulation-for-pipes" for n in range(3, 8)},
    **{n: "pannels-3d-prof" for n in range(42, 47)},
    47: "pannels-pvc-panel",
    48: "pipes-and-fittings-corrugated-drainage-pipes",
    **{n: "pipes-and-fittings-polyethylene-pipes-and-fittings" for n in (49, 50, 51, 52)},
    **{n: "pipes-and-fittings-polypropylene-pipes-and-fittings" for n in (53, 54, 55, 56)},
    **{n: "pipes-and-fittings-sewer-pipes-and-fittings" for n in (57, 58, 59)},
    60: "ribbons-furniture-ribbons",
    61: "ribbons-soft-edge-profile",
    62: "ribbons-soft-profile-edge-with-bead",
    63: "skirting-boards-kitchen-boards-trim",
    64: "skirting-boards-kitchen-boards-trim",
    **{n: "skirting-boards-traditional-skirting-boards" for n in range(65, 71)},
    **{n: "skirting-boards-shockproof-skirting-boards" for n in range(71, 75)},
    75: "suspended-ceilings-multi-level-suspended-ceilings",
    76: "suspended-ceilings-suspended-ceilings-in-abstract-style",
    77: "suspended-ceilings-suspended-ceilings-in-the-form-of-stone",
    78: "suspended-ceilings-suspended-ceilings-in-the-form-of-wood",
    79: "suspended-ceilings-suspended-ceilings-with-decorative-foil",
    80: "windowsill-pvc-windowsill",
}
ASSUMED_SUBCATEGORY = {
    49: "Compression fittings placed under polyethylene pipes",
    50: "Drip irrigation fittings placed under polyethylene pipes",
    53: "PPR fittings placed under polypropylene pipes",
    **{n: "'Плинтусы коллекции …' placed under traditional skirting boards" for n in range(65, 71)},
    **{n: "'Коллекция …' placed under shockproof skirting boards" for n in range(71, 75)},
}

# Spec keys that the product page would read as mm dimensions; renamed to avoid that.
DIMENSION_KEYS = {"height", "width", "depth", "length"}
CODE_LABEL = {"am": "Կոդ", "ru": "Код", "en": "Code"}
MAX_OPTIONS = 3


def slugify(text: str) -> str:
    text = text.lower().replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-") or "item"


def localized(am, ru, en) -> dict:
    clean = lambda v: re.sub(r"\s+", " ", str(v)).strip() if v is not None else ""
    return {"am": clean(am), "ru": clean(ru), "en": clean(en)}


HEADERS = {"User-Agent": "Mozilla/5.0 (catalog-import)"}


def open_url(url: str):
    return urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60)


def fetch_json(url: str):
    with open_url(url) as res:
        return json.load(res)


def download(url: str, target: Path) -> bool:
    if target.exists():
        return True
    try:
        quoted = urllib.parse.quote(url, safe=":/?=&%")
        with open_url(quoted) as res:
            target.write_bytes(res.read())
        return True
    except Exception as exc:  # noqa: BLE001 - best effort placeholder download
        print(f"  ! could not download {url}: {exc}")
        return False


def save_webp(data: bytes, target: Path):
    img = Image.open(io.BytesIO(data))
    img = img.convert("RGB")
    img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
    img.save(target, "WEBP", quality=82)
    return img.size


def load_categories():
    """Live category tree, with photos downloaded locally (used as product placeholders)."""
    live = fetch_json(f"{LIVE}/api/categories")
    by_id = {c["id"]: c for c in live}
    folder = UPLOADS / "categories"
    folder.mkdir(parents=True, exist_ok=True)
    categories = []
    for c in live:
        image = c.get("image") or ""
        local = ""
        if image:
            ext = Path(urllib.parse.urlparse(image).path).suffix.lower() or ".jpg"
            original = folder / f"{c['slug']}.original{ext}"
            target = folder / f"{c['slug']}.webp"
            if download(f"{LIVE}{image}" if image.startswith("/") else image, original):
                # Live originals go up to ~4 MB; keep a resized WebP like the spec images.
                save_webp(original.read_bytes(), target)
                original.unlink()
                local = f"/uploads/catalog-import/categories/{target.name}"
        parent = by_id.get(c.get("parentId") or "")
        categories.append(
            {
                "slug": c["slug"],
                "name": c["name"],
                "description": c.get("description") or {"am": "", "ru": "", "en": ""},
                "parentSlug": parent["slug"] if parent else None,
                "image": local or None,
            }
        )
    # Parents first so the seeder can resolve parent ids in order.
    categories.sort(key=lambda c: (c["parentSlug"] is not None, c["slug"]))
    return categories


def extract_spec_images(ws, row_to_no):
    folder = UPLOADS / "specs"
    folder.mkdir(parents=True, exist_ok=True)
    images = defaultdict(lambda: {"am": [], "ru": [], "en": []})
    counters = defaultdict(int)
    for im in ws._images:  # noqa: SLF001 - openpyxl keeps drawings here
        row = im.anchor._from.row + 1
        col = im.anchor._from.col + 1
        lang = LANG_COLUMNS.get(col)
        no = row_to_no.get(row)
        if not lang or no is None:
            continue
        counters[(no, lang)] += 1
        name = f"{no:03d}-{lang}-{counters[(no, lang)]}.webp"
        target = folder / name
        if not target.exists():
            save_webp(im._data(), target)
        images[no][lang].append(f"/uploads/catalog-import/specs/{name}")
    return images


def spec_key(label_en: str) -> str:
    key = slugify(label_en)
    return f"{key}-spec" if key in DIMENSION_KEYS else key


def build_specs(codes: "OrderedDict[str, OrderedDict[str, dict]]", with_options: bool):
    """Split parameters into product specs (same for every code) and options (they differ)."""
    params: "OrderedDict[str, dict]" = OrderedDict()
    for rows in codes.values():
        for key, row in rows.items():
            params.setdefault(key, row["label"])

    constant, varying = [], []
    for key, label in params.items():
        values = [codes[c].get(key, {}).get("value") for c in codes]
        distinct = {json.dumps(v, ensure_ascii=False, sort_keys=True) for v in values}
        (constant if len(distinct) == 1 and values[0] is not None else varying).append((key, label))

    specs = []
    for key, label in constant:
        value = next(iter(codes.values()))[key]["value"]
        specs.append({"key": key, "label": label, "value": value})

    options, leftovers = [], []
    code_list = list(codes)
    if with_options and len(code_list) > 1 and varying:
        def selector_rank(item):
            key = item[0]
            # Weight and quantities follow from the variant; never pick them over real dimensions.
            derived = any(word in key for word in ("weight", "qty", "quantity"))
            distinct = len({json.dumps(codes[c].get(key, {}).get("value"), ensure_ascii=False) for c in code_list})
            return (derived, distinct)

        chosen, combos = [], None
        for item in sorted(varying, key=selector_rank):
            if len(chosen) >= MAX_OPTIONS:
                break
            chosen.append(item)
            combos = {
                tuple(json.dumps(codes[c].get(k, {}).get("value"), ensure_ascii=False) for k, _ in chosen)
                for c in code_list
            }
            if len(combos) == len(code_list):
                break
        unique = combos is not None and len(combos) == len(code_list)
        if not unique:
            # Parameters can't tell the codes apart (e.g. a copied column in the source):
            # one "Code" selector is clearer than several overlapping ones.
            chosen = [("code", CODE_LABEL)]
        for key, label in chosen:
            values = OrderedDict()
            for c in code_list:
                if key == "code":
                    v = {"am": c, "ru": c, "en": c}
                else:
                    v = codes[c].get(key, {}).get("value") or {"am": "—", "ru": "—", "en": "—"}
                values.setdefault(json.dumps(v, ensure_ascii=False, sort_keys=True), v)
            options.append({"key": key, "label": label, "values": list(values.values())})
        chosen_keys = {k for k, _ in chosen}
        leftovers = [(k, l) for k, l in varying if k not in chosen_keys]
    else:
        leftovers = varying

    # Parameters that still differ per code: show every value (product page has no per-variant specs).
    for key, label in leftovers:
        seen = OrderedDict()
        for c in code_list:
            v = codes[c].get(key, {}).get("value")
            if v:
                seen.setdefault(v["en"], v)
        joined = {lang: " / ".join(v[lang] for v in seen.values()) for lang in ("am", "ru", "en")}
        specs.append({"key": key, "label": label, "value": joined, "variesByCode": True})

    variants = []
    for index, c in enumerate(code_list):
        selection = {}
        for opt in options:
            if opt["key"] == "code":
                selection["code"] = c
            else:
                v = codes[c].get(opt["key"], {}).get("value") or {"en": "—"}
                selection[opt["key"]] = v["en"]
        variants.append(
            {
                "code": c,
                "isDefault": index == 0,
                "options": selection,
                "params": {k: row["value"] for k, row in codes[c].items()},
            }
        )
    return specs, options, variants


def main(xlsx_path: str):
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    ws = wb["Каталог"]
    header = [c.value for c in ws[1]]
    rows = list(ws.iter_rows(min_row=2, values_only=True))
    row_to_no = {i + 2: int(r[0]) for i, r in enumerate(rows) if r[0] is not None}

    # Spec table: product № -> code -> param key -> {label, value}
    spec_rows = list(wb["Характеристики (таблица)"].iter_rows(min_row=2, values_only=True))
    specs_by_no: dict[int, OrderedDict] = defaultdict(OrderedDict)
    general_specs_by_no: dict[int, list] = defaultdict(list)  # rows without a code: whole product
    current_code_key: dict[tuple, str] = {}  # (no, code) -> key of the variant being filled
    repeat_count: dict[tuple, int] = defaultdict(int)
    for no, _name, _pic, code, p_am, v_am, p_ru, v_ru, p_en, v_en in spec_rows:
        if no is None:
            continue
        no = int(no)
        key = spec_key(str(p_en or p_ru or p_am))
        entry = {"label": localized(p_am, p_ru, p_en), "value": localized(v_am, v_ru, v_en)}
        code = str(code or "").strip()
        if not code:
            general_specs_by_no[no].append({"key": key, **entry})
            continue
        # The same code can appear twice for different items (e.g. ГФ25 in 50 m and 25 m rolls):
        # a parameter repeating for the current code starts a new variant.
        variant_key = current_code_key.get((no, code), code)
        if key in specs_by_no[no].get(variant_key, {}):
            repeat_count[(no, code)] += 1
            variant_key = f"{code} ({repeat_count[(no, code)] + 1})"
        current_code_key[(no, code)] = variant_key
        specs_by_no[no].setdefault(variant_key, OrderedDict())[key] = entry

    print("Downloading live category tree and photos…")
    categories = load_categories()
    category_image = {c["slug"]: c["image"] for c in categories}

    print("Extracting embedded spec images…")
    spec_images = extract_spec_images(ws, row_to_no)

    products, collections, accessories = [], [], []
    seen_rows: dict[int, dict] = {}
    for r in rows:
        no = int(r[0])
        notes = [str(r[15]).strip()] if r[15] else []
        if no in seen_rows:  # product split over several rows (one per image)
            seen_rows[no]["notes"].extend(n for n in notes if n not in seen_rows[no]["notes"])
            continue
        name_ru = re.sub(r"\s*\(картинка \d+ из \d+\)\s*$", "", str(r[3] or "")).strip()
        item = {
            "no": no,
            "sourceCategory": r[1],
            "name": localized(r[2], name_ru, r[4]),
            "description": localized(r[11], r[12], r[13]),
            "specImages": spec_images.get(no, {"am": [], "ru": [], "en": []}),
            "liveImageUrls": [u.strip() for u in str(r[14] or "").splitlines() if u.strip()],
            "notes": notes,
        }
        codes = specs_by_no.get(no, OrderedDict())
        is_accessory = r[1] == ACCESSORIES
        specs, options, variants = build_specs(codes, with_options=not is_accessory)
        # Rows without a code describe the whole product (e.g. drawing dimensions).
        specs = general_specs_by_no.get(no, []) + specs
        # A single code is the product's own article number; keep it visible.
        if len(codes) == 1:
            only = next(iter(codes))
            specs.insert(0, {"key": "code", "label": CODE_LABEL, "value": {"am": only, "ru": only, "en": only}})
        item.update({"specs": specs, "options": options, "variants": variants, "codes": list(codes)})

        if is_accessory:
            item["kind"] = "collection"
            collections.append(item)
            # Accessories are products now (collections are the skirting-board set pieces):
            # same data, but with selectors where several codes differ.
            a_specs, a_options, a_variants = build_specs(codes, with_options=True)
            a_specs = general_specs_by_no.get(no, []) + a_specs
            if len(codes) == 1:
                only = next(iter(codes))
                a_specs.insert(0, {"key": "code", "label": CODE_LABEL, "value": {"am": only, "ru": only, "en": only}})
            accessories.append({
                **item,
                "kind": "accessory",
                "categorySlug": ACCESSORY_CATEGORY["slug"],
                "specs": a_specs,
                "options": a_options,
                "variants": a_variants,
            })
        else:
            sub = SUBCATEGORY.get(no)
            item["kind"] = "product"
            item["categorySlug"] = sub or TOP_CATEGORY[r[1]]
            if no in ASSUMED_SUBCATEGORY:
                item["assumption"] = ASSUMED_SUBCATEGORY[no]
            products.append(item)
        seen_rows[no] = item

    # Unique slugs / skus, and images (category photo first, then the EN spec images).
    def finish(items, prefix):
        used = set()
        for item in items:
            base = slugify(item["name"]["en"] or item["name"]["ru"])
            slug, n = base, 2
            while slug in used:
                slug, n = f"{base}-{n}", n + 1
            used.add(slug)
            item["slug"] = slug
            # Single-code items use their code as SKU when no other item has the same code.
            code = item["codes"][0] if len(item["codes"]) == 1 else None
            same_code = sum(1 for other in items if other["codes"] == item["codes"])
            item["sku"] = code if code and same_code == 1 else f"{prefix}-{item['no']:03d}"
            photo = category_image.get(item.get("categorySlug", ""))
            spec_imgs = item["specImages"]["en"] or item["specImages"]["ru"] or item["specImages"]["am"]
            item["images"] = ([photo] if photo else []) + spec_imgs
            item["imageIsPlaceholder"] = True

    finish(products, "CMF")
    finish(collections, "CMF-A")
    finish(accessories, "CMF-A")

    used_skus = set()
    for item in products + accessories:
        for v in item["variants"]:
            sku = v["code"]
            n = 2
            while sku in used_skus:
                sku, n = f"{v['code']} ({n})", n + 1
            used_skus.add(sku)
            v["sku"] = sku

    remarks = [str(r[0]).strip("• ").strip() for r in wb["Замечания"].iter_rows(values_only=True) if r[0]]
    overview = {
        "source": Path(xlsx_path).name,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "summary": {
            "excelRows": len(rows),
            "products": len(products),
            "accessoriesAsCollections": len(collections),
            "accessoryProducts": len(accessories),
            "accessoryVariants": sum(len(a["variants"]) for a in accessories if a["options"]),
            "categories": len(categories),
            "variants": sum(len(p["variants"]) for p in products),
            "productsWithOptions": sum(1 for p in products if p["options"]),
            "itemsWithoutSpecs": [i["no"] for i in products + collections if not i["codes"]],
            "specImagesExtracted": sum(len(v) for i in spec_images.values() for v in i.values()),
            "byCategory": {
                slug: sum(1 for p in products if p["categorySlug"] == slug)
                for slug in sorted({p["categorySlug"] for p in products})
            },
        },
        "assumptions": [
            "Product photos are placeholders: each product uses its live subcategory photo, followed by the English spec image(s) from the workbook.",
            "Spec values are stored per language in this JSON; the database keeps one string per spec, so the seeder writes the English value (options keep all three languages).",
            "Parameters that differ per code and are not used as options are listed as all values joined with ' / '.",
            "Accessories ('Аксессуары для оформления интерьера') are imported as collections, which the site shows under Accessories.",
            *sorted({f"#{no}: {text}" for no, text in ASSUMED_SUBCATEGORY.items()}),
        ],
        "sourceRemarks": remarks[1:] if remarks and remarks[0].startswith("Что") else remarks,
        "columns": header,
        "categories": categories,
        "products": products,
        "collections": collections,
        # Same 34 accessories as products (import-interior-accessories.cjs).
        "accessoryCategory": ACCESSORY_CATEGORY,
        "accessories": accessories,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(overview, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(overview["summary"], ensure_ascii=False, indent=2))
    print(f"Wrote {OUT_JSON.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
