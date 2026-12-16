#!/usr/bin/env node
'use strict';
/**
 * Turn the shockproof skirting-board photo folder into web images + a manifest.
 * Runs on a dev machine (needs `sharp` from the repo root); prod only receives the output.
 *
 *   node server/scripts/catalog-import/optimize-shockproof-images.cjs "content/Հարվածակայուն շրիշակներ"
 *
 * Source layout (one folder per series):
 *   <Series>/<colour>[ 100mm|120mm| 80].png      skirting board photo per colour (80 mm unless the name says otherwise)
 *   <Series>/Комплекты/1..4/<colour>.png         the 4 matching pieces of that colour's set
 *   <Series>/Комплекты/Крепеж/*.png              fasteners shared by every set of the series
 *
 * Writes (originals are never changed):
 *   server/uploads/catalog-import/shockproof/<series>/<file>.webp       2000 px, WebP q88
 *   server/uploads/catalog-import/shockproof/<series>/<file>-thumb.webp 600 px, for cards and colour swatches
 *   server/data/catalog-import/shockproof-manifest.json                 what import-shockproof.cjs reads
 * Existing outputs are reused, so re-runs only convert new files.
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const sharp = createRequire(path.join(ROOT, 'package.json'))('sharp');

const OUT_DIR = path.join(ROOT, 'server', 'uploads', 'catalog-import', 'shockproof');
const PUBLIC_PREFIX = '/uploads/catalog-import/shockproof';
const MANIFEST = path.join(ROOT, 'server', 'data', 'catalog-import', 'shockproof-manifest.json');
const FULL = { width: 2000, quality: 88 };
const THUMB = { width: 600, quality: 82 };
const KIT_DIR = 'Комплекты';
const FASTENER_DIR = 'Крепеж';

const source = process.argv[2];
if (!source || !fs.existsSync(source)) {
  console.error('usage: node optimize-shockproof-images.cjs "<folder with the series folders>"');
  process.exit(1);
}

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
function slugify(text) {
  return text
    .toLowerCase()
    .split('')
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const pngs = (dir) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort((a, b) => a.localeCompare(b, 'ru'))
    : [];

/** "БЕЛ 001 100mm" -> { colour: "БЕЛ 001", size: 100 }; Modern's "232 CAPPUCCINO 80" -> size 80. */
function parseBoardName(file) {
  let name = path.parse(file).name.trim().replace(/\s+/g, ' ');
  let size = 80;
  const mm = name.match(/^(.*) (\d{2,3}) ?mm$/i);
  const bare = name.match(/^(.*\D) (80|100|120)$/);
  if (mm) [name, size] = [mm[1], Number(mm[2])];
  // A bare trailing number is a size only when a colour code is left ("ДУБ ИМП 100" is colour 100).
  else if (bare && /\d{3}/.test(bare[1])) [name, size] = [bare[1], Number(bare[2])];
  return { colour: name.trim(), size };
}

/** Colours are matched across board photos and set pieces by their 3-digit code. */
function colourKey(colour) {
  const code = colour.match(/\d{3}/);
  return code ? code[0] : slugify(colour);
}

async function convert(srcFile, seriesSlug, baseName) {
  const dir = path.join(OUT_DIR, seriesSlug);
  fs.mkdirSync(dir, { recursive: true });
  const full = path.join(dir, `${baseName}.webp`);
  const thumb = path.join(dir, `${baseName}-thumb.webp`);
  const opts = { effort: 5, smartSubsample: true };
  if (!fs.existsSync(full)) {
    await sharp(srcFile).flatten({ background: '#ffffff' }).resize(FULL.width, FULL.width, { fit: 'inside', withoutEnlargement: true }).webp({ quality: FULL.quality, ...opts }).toFile(full);
  }
  if (!fs.existsSync(thumb)) {
    await sharp(srcFile).flatten({ background: '#ffffff' }).resize(THUMB.width, THUMB.width, { fit: 'inside', withoutEnlargement: true }).webp({ quality: THUMB.quality, ...opts }).toFile(thumb);
  }
  return {
    image: `${PUBLIC_PREFIX}/${seriesSlug}/${baseName}.webp`,
    thumb: `${PUBLIC_PREFIX}/${seriesSlug}/${baseName}-thumb.webp`,
    bytes: fs.statSync(full).size + fs.statSync(thumb).size,
  };
}

async function main() {
  const series = [];
  let inBytes = 0;
  let outBytes = 0;
  let done = 0;
  const warnings = [];

  for (const folder of fs.readdirSync(source).sort()) {
    const seriesDir = path.join(source, folder);
    if (!fs.statSync(seriesDir).isDirectory()) continue;
    const seriesSlug = slugify(folder);
    const colours = new Map();

    for (const file of pngs(seriesDir)) {
      const { colour, size } = parseBoardName(file);
      const key = colourKey(colour);
      const entry = colours.get(key) ?? { key, name: colour, boards: [], setPieces: [] };
      if (size === 80 || !colours.has(key)) entry.name = colour;
      const out = await convert(path.join(seriesDir, file), seriesSlug, `board-${key}-${size}`);
      inBytes += fs.statSync(path.join(seriesDir, file)).size;
      outBytes += out.bytes;
      done += 1;
      entry.boards.push({ size, source: file, image: out.image, thumb: out.thumb });
      colours.set(key, entry);
      process.stdout.write(`\r${done} images converted`);
    }

    const kitRoot = path.join(seriesDir, KIT_DIR);
    const pieceDirs = fs.existsSync(kitRoot)
      ? fs.readdirSync(kitRoot).filter((d) => /^\d+$/.test(d)).sort((a, b) => Number(a) - Number(b))
      : [];
    for (const piece of pieceDirs) {
      for (const file of pngs(path.join(kitRoot, piece))) {
        const key = colourKey(parseBoardName(file).colour);
        const entry = colours.get(key);
        if (!entry) {
          warnings.push(`${folder}/${KIT_DIR}/${piece}/${file}: no board photo with colour ${key}`);
          continue;
        }
        const src = path.join(kitRoot, piece, file);
        const out = await convert(src, seriesSlug, `set-${key}-${piece}`);
        inBytes += fs.statSync(src).size;
        outBytes += out.bytes;
        done += 1;
        entry.setPieces.push({ piece: Number(piece), source: `${piece}/${file}`, image: out.image, thumb: out.thumb });
        process.stdout.write(`\r${done} images converted`);
      }
    }

    const fasteners = [];
    for (const file of pngs(path.join(kitRoot, FASTENER_DIR))) {
      const src = path.join(kitRoot, FASTENER_DIR, file);
      const out = await convert(src, seriesSlug, `fastener-${slugify(path.parse(file).name) || 'item'}`);
      inBytes += fs.statSync(src).size;
      outBytes += out.bytes;
      done += 1;
      fasteners.push({ source: file, image: out.image, thumb: out.thumb });
    }

    for (const entry of colours.values()) {
      entry.boards.sort((a, b) => a.size - b.size);
      if (entry.setPieces.length !== pieceDirs.length) {
        warnings.push(`${folder}: colour ${entry.name} has ${entry.setPieces.length} of ${pieceDirs.length} set pieces`);
      }
    }
    series.push({ folder, slug: seriesSlug, fasteners, colours: [...colours.values()] });
  }

  const manifest = {
    source: path.basename(path.resolve(source)),
    generatedAt: new Date().toISOString(),
    image: { full: FULL, thumb: THUMB, format: 'webp' },
    series,
    warnings,
  };
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

  const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
  console.log(`\n${done} images: ${mb(inBytes)} -> ${mb(outBytes)} (full + thumbs) in ${path.relative(ROOT, OUT_DIR)}`);
  for (const s of series) {
    console.log(`  ${s.folder}: ${s.colours.length} colours, ${s.colours.reduce((n, c) => n + c.boards.length, 0)} board photos, ${s.fasteners.length} fasteners`);
  }
  if (warnings.length) console.log(`Warnings:\n  ${warnings.join('\n  ')}`);
  console.log(`Manifest: ${path.relative(ROOT, MANIFEST)}`);
}

main().catch((error) => {
  console.error(`\nERROR: ${error.stack || error.message}`);
  process.exit(1);
});
