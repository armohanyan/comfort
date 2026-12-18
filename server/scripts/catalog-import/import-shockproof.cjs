#!/usr/bin/env node
'use strict';
/**
 * Import the shockproof skirting-board series (Avant-Garde, Classic, Modern, Retro, System, UNI)
 * with every colour and each colour's matching set (collection).
 *
 *   node server/scripts/catalog-import/import-shockproof.cjs            # dry run: prints the plan
 *   node server/scripts/catalog-import/import-shockproof.cjs --apply    # writes, in one transaction
 *
 * Reads server/data/catalog-import/shockproof-manifest.json (made by optimize-shockproof-images.cjs);
 * the images it lists must already be in server/uploads/catalog-import/shockproof
 * (or pass --uploads=<dir> pointing at the API's uploads folder).
 * Connection: MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE.
 *
 * What it changes, and nothing else:
 * - the 6 series products (found by SKU CMF-065…070, else by slug) move to the shockproof
 *   category and get a photo gallery; name, description and specs stay as they are;
 * - their size/colour options and variants are rebuilt: one variant per colour and size,
 *   each with its own SKU and photo; colour swatches use the photo thumbnails;
 * - every set piece is its own collection, per series: connector, outer corner, inner corner,
 *   end caps (source folders 1–4). Each holds all colours as photo variants
 *   (gallery_variants[].colorId = the colour option value), so the product page can show the
 *   piece in the colour being viewed;
 * - the fastener (from Classic's folder) is one shared collection linked to every series,
 *   listed last;
 * - colour names come translated from shockproof-colours.json (ru keeps the printed name).
 * Re-running replaces only rows it created (deterministic ids), including the one-collection-
 * per-colour sets that earlier versions of this script created.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const uploadsArg = process.argv.find((a) => a.startsWith('--uploads='));
const UPLOADS = path.resolve(uploadsArg ? uploadsArg.slice('--uploads='.length) : path.join(__dirname, '..', '..', 'uploads'));
const MANIFEST = path.join(__dirname, '..', '..', 'data', 'catalog-import', 'shockproof-manifest.json');
const COLOURS = path.join(__dirname, '..', '..', 'data', 'catalog-import', 'shockproof-colours.json');

/** Set pieces by source folder number (identified from the photos); Classic also has a fastener. */
const PARTS = {
  1: { key: 'connector', name: { am: 'Միացնող', ru: 'Соединитель', en: 'Connector' } },
  2: { key: 'outer-corner', name: { am: 'Արտաքին անկյուն', ru: 'Наружный угол', en: 'Outer corner' } },
  3: { key: 'inner-corner', name: { am: 'Ներքին անկյուն', ru: 'Внутренний угол', en: 'Inner corner' } },
  4: { key: 'end-caps', name: { am: 'Ծայրափակիչներ (ձախ և աջ)', ru: 'Заглушки (левая и правая)', en: 'End caps (left and right)' } },
};
const FASTENER = { key: 'fastener', name: { am: 'Ամրակ', ru: 'Крепёж', en: 'Fastener' } };
const TARGET_CATEGORY = 'skirting-boards-shockproof-skirting-boards';

/** Folder slug -> the catalog product it belongs to (from "Comfort каталог и характеристики.xlsx"). */
const SERIES = {
  avangard: { sku: 'CMF-065', slug: 'avant-garde-skirting-boards', prefix: 'Авг', name: { am: 'Ավանգարդ', ru: 'Авангард', en: 'Avant-Garde' } },
  classic: { sku: 'CMF-066', slug: 'classic-skirting-boards', prefix: 'Клс', name: { am: 'Կլասսիկ', ru: 'Классик', en: 'Classic' } },
  modern: { sku: 'CMF-067', slug: 'modern-skirting-boards', prefix: 'Мод', name: { am: 'Մոդեռն', ru: 'Модерн', en: 'Modern' } },
  retro: { sku: 'CMF-068', slug: 'retro-skirting-boards', prefix: 'Рет', name: { am: 'Ռետրո', ru: 'Ретро', en: 'Retro' } },
  system: { sku: 'CMF-069', slug: 'system-skirting-boards', prefix: 'Си', name: { am: 'Սիսթեմ', ru: 'Система', en: 'System' } },
  uni: { sku: 'CMF-070', slug: 'uni-skirting-boards', prefix: 'Юни', name: { am: 'Յունի', ru: 'Юни', en: 'UNI' } },
};
const SIZE_OPTION = { key: 'drawing-dimensions-mm', label: { am: 'Չափսեր (մմ)', ru: 'Размеры на чертеже (мм)', en: 'Drawing dimensions (mm)' } };
const COLOUR_OPTION = { key: 'color', label: { am: 'Գույն', ru: 'Цвет', en: 'Colour' } };
const WHITE = { am: 'Սպիտակ', ru: 'Белый', en: 'White' };

const NAMESPACE = 'comfort-shockproof';
function stableId(...parts) {
  const hex = crypto.createHash('sha1').update([NAMESPACE, ...parts].join('|')).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const json = (value) => JSON.stringify(value ?? null);
const parseJson = (value, fallback) => {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};
const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
const slugify = (text) =>
  text.toLowerCase().split('').map((ch) => TRANSLIT[ch] ?? ch).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function loadMysql() {
  for (const candidate of [process.env.MYSQL2_PATH, path.resolve(process.cwd(), 'node_modules/mysql2/promise'), path.join(__dirname, '..', '..', 'node_modules/mysql2/promise'), 'mysql2/promise']) {
    if (!candidate) continue;
    try {
      return require(candidate);
    } catch {
      /* next */
    }
  }
  throw new Error('mysql2 not found: run from the server folder or set MYSQL2_PATH');
}

const COLOUR_NAMES = JSON.parse(fs.readFileSync(COLOURS, 'utf8')).colours;

/** Translated colour name (shockproof-colours.json); falls back to the printed name. */
function colourLabel(colour) {
  const known = COLOUR_NAMES[colour.name];
  if (known) return { am: known.am, ru: known.ru, en: known.en };
  if (colour.key === '001') return { am: `${WHITE.am} 001`, ru: `${WHITE.ru} 001`, en: `${WHITE.en} 001` };
  return { am: colour.name, ru: colour.name, en: colour.name };
}

/** "System" + "Outer corner" in each language. */
function pieceName(series, part) {
  return {
    am: `${series.am} ${part.am.charAt(0).toLocaleLowerCase('hy')}${part.am.slice(1)}`,
    ru: `${part.ru} ${series.ru}`,
    en: `${series.en} ${part.en.charAt(0).toLowerCase()}${part.en.slice(1)}`,
  };
}

function buildPlan(manifest, products) {
  const plan = { products: [], options: [], values: [], variants: [], variantValues: [], collections: [], links: [], missing: [], legacyCollectionIds: [] };
  for (const series of manifest.series) {
    const cfg = SERIES[series.slug];
    if (!cfg) throw new Error(`no product configured for image folder "${series.folder}"`);
    const product = products.find((p) => p.sku === cfg.sku) || products.find((p) => p.slug === cfg.slug);
    if (!product) {
      plan.missing.push(`${cfg.sku} / ${cfg.slug}`);
      continue;
    }
    const specImages = parseJson(product.images, []).filter((url) => url.includes('/specs/'));
    // White first, then the order of the photo folder.
    const colours = [...series.colours].sort((a, b) => (a.key === '001' ? -1 : b.key === '001' ? 1 : 0));
    const white = colours.find((c) => c.key === '001') ?? colours[0];
    const cover = white.boards.find((b) => b.size === 80) ?? white.boards[0];
    plan.products.push({ id: product.id, slug: product.slug, sku: product.sku, images: [cover.image, ...specImages] });

    const sizes = [...new Set(colours.flatMap((c) => c.boards.map((b) => b.size)))].sort((a, b) => a - b);
    const sizeOptionId = stableId('option', product.id, SIZE_OPTION.key);
    const colourOptionId = stableId('option', product.id, COLOUR_OPTION.key);
    plan.options.push(
      { id: sizeOptionId, productId: product.id, key: SIZE_OPTION.key, label: SIZE_OPTION.label, uiType: 'buttons', sortOrder: 0 },
      { id: colourOptionId, productId: product.id, key: COLOUR_OPTION.key, label: COLOUR_OPTION.label, uiType: 'swatches', sortOrder: 1 },
    );
    const sizeValueId = new Map();
    sizes.forEach((size, index) => {
      const id = stableId('value', product.id, 'size', size);
      sizeValueId.set(size, id);
      const label = `${size} x 16`;
      plan.values.push({ id, optionId: sizeOptionId, label: { am: label, ru: label, en: label }, value: label, swatchUrl: null, sortOrder: index });
    });

    colours.forEach((colour, colourIndex) => {
      const label = colourLabel(colour);
      const colourValueId = stableId('value', product.id, 'colour', colour.key);
      const swatch = (colour.boards.find((b) => b.size === 80) ?? colour.boards[0]).thumb;
      plan.values.push({ id: colourValueId, optionId: colourOptionId, label, value: colour.name, swatchUrl: swatch, sortOrder: colourIndex });

      for (const board of colour.boards) {
        const id = stableId('variant', product.id, colour.key, board.size);
        plan.variants.push({
          id,
          productId: product.id,
          sku: `${cfg.prefix}${board.size} ${colour.name}`.slice(0, 80),
          imageUrl: board.image,
          thumbUrl: board.thumb,
          images: [board.image, ...specImages],
          isDefault: colour === white && board === cover ? 1 : 0,
          sortOrder: colourIndex * 10 + sizes.indexOf(board.size),
        });
        plan.variantValues.push({ variantId: id, valueId: sizeValueId.get(board.size) }, { variantId: id, valueId: colourValueId });
      }

      // Earlier versions made one collection per colour; they are removed on re-run.
      plan.legacyCollectionIds.push(stableId('set', product.id, colour.key));
    });

    // One collection per set piece, with every colour that has that piece as a photo variant.
    const pieceNumbers = [...new Set(colours.flatMap((c) => c.setPieces.map((p) => p.piece)))].sort((a, b) => a - b);
    pieceNumbers.forEach((pieceNumber, partIndex) => {
      const part = PARTS[pieceNumber];
      if (!part) throw new Error(`${series.folder}: unknown set piece folder "${pieceNumber}"`);
      const withPiece = colours
        .map((colour) => ({ colour, photo: colour.setPieces.find((p) => p.piece === pieceNumber) }))
        .filter((entry) => entry.photo);
      const cover = withPiece.find((entry) => entry.colour === white) ?? withPiece[0];
      const name = pieceName(cfg.name, part.name);
      const collectionId = stableId('piece', product.id, part.key);
      plan.collections.push({
        id: collectionId,
        slug: `${slugify(cfg.name.en)}-${part.key}`,
        name,
        description: {
          am: `${part.name.am} «${cfg.name.am}» շրիշակի համար։ Հասանելի է շրիշակի բոլոր գույներով։`,
          ru: `${part.name.ru} для плинтуса «${cfg.name.ru}». Есть во всех цветах плинтуса.`,
          en: `${part.name.en} for the ${cfg.name.en} skirting board, in every colour of the board.`,
        },
        images: [cover.photo.image],
        // The photo row is the colour choice; colorId ties a photo to the board's colour option value.
        gallery: withPiece.map(({ colour, photo }) => ({
          id: stableId('piece-colour', product.id, part.key, colour.key),
          colorId: colour.name,
          name: colourLabel(colour),
          thumbUrl: photo.thumb,
          imageUrl: photo.image,
        })),
        colors: withPiece.map(({ colour }) => ({ id: colour.name, name: colourLabel(colour), hex: '' })),
        sortKey: `${series.slug}|${String(partIndex).padStart(2, '0')}`,
      });
      plan.links.push({ productId: product.id, collectionId });
    });

    // Earlier versions made the fastener a collection of its own series only.
    series.fasteners.forEach((_, index) => plan.legacyCollectionIds.push(stableId('piece', product.id, FASTENER.key, index)));
  }

  // Fasteners fit every series and every colour: one shared collection each, linked to all
  // series, listed after the set pieces.
  const fasteners = manifest.series.flatMap((series) => series.fasteners);
  fasteners.forEach((fastener, index) => {
    const collectionId = stableId('piece', 'all-series', FASTENER.key, index);
    plan.collections.push({
      id: collectionId,
      slug: `skirting-board-${FASTENER.key}${index ? `-${index + 1}` : ''}`,
      name: FASTENER.name,
      description: {
        am: `${FASTENER.name.am} շրիշակների համար։ Համապատասխանում է բոլոր սերիաներին և գույներին։`,
        ru: `${FASTENER.name.ru} для плинтусов. Подходит ко всем сериям и цветам.`,
        en: `${FASTENER.name.en} for skirting boards. Fits every series and colour.`,
      },
      images: [fastener.image],
      gallery: [],
      colors: [],
      sortKey: `~|${String(index).padStart(2, '0')}`,
    });
    plan.products.forEach((product) => plan.links.push({ productId: product.id, collectionId }));
  });
  return plan;
}

function missingFiles(manifest) {
  const urls = manifest.series.flatMap((s) => [
    ...s.fasteners.flatMap((f) => [f.image, f.thumb]),
    ...s.colours.flatMap((c) => [...c.boards, ...c.setPieces].flatMap((x) => [x.image, x.thumb])),
  ]);
  return urls.filter((url) => !fs.existsSync(path.join(UPLOADS, url.replace(/^\/uploads\//, ''))));
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const absent = missingFiles(manifest);
  if (absent.length) {
    throw new Error(`${absent.length} image(s) missing under ${UPLOADS}, e.g. ${absent[0]}: copy server/uploads/catalog-import/shockproof first`);
  }

  const db = await loadMysql().createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'utf8mb4',
  });
  try {
    const [[{ dbName }]] = await db.query('select database() as dbName');
    const [[category]] = await db.query('select id from categories where slug = ?', [TARGET_CATEGORY]);
    if (!category) throw new Error(`category ${TARGET_CATEGORY} not found in ${dbName}`);
    const skus = Object.values(SERIES).map((s) => s.sku);
    const slugs = Object.values(SERIES).map((s) => s.slug);
    const [products] = await db.query('select p.id, p.slug, p.sku, p.images, c.slug as category from products p left join categories c on c.id = p.category_id where p.sku in (?) or p.slug in (?)', [skus, slugs]);

    const plan = buildPlan(manifest, products);
    if (plan.missing.length) throw new Error(`products not found in ${dbName}: ${plan.missing.join(', ')}`);
    const productIds = plan.products.map((p) => p.id);
    // Ours = the piece collections now, plus the per-colour sets older versions created.
    const collectionIds = [...plan.collections.map((c) => c.id), ...plan.legacyCollectionIds];

    const conflicts = [];
    const [variantClash] = await db.query('select sku, product_id from product_variants where sku in (?) and product_id not in (?)', [plan.variants.map((v) => v.sku), productIds]);
    variantClash.forEach((v) => conflicts.push(`variant SKU ${v.sku} is used by another product (${v.product_id})`));
    const [slugClash] = await db.query('select slug from collections where slug in (?) and id not in (?)', [plan.collections.map((c) => c.slug), collectionIds]);
    slugClash.forEach((c) => conflicts.push(`collection slug ${c.slug} already exists`));
    const [[before]] = await db.query(
      'select (select count(*) from product_variants where product_id in (?)) variants, (select count(*) from product_options where product_id in (?)) options, (select count(*) from product_collections where product_id in (?)) links, (select count(*) from collections where id in (?)) collections',
      [productIds, productIds, productIds, collectionIds],
    );

    console.log(
      JSON.stringify(
        {
          database: dbName,
          mode: APPLY ? 'APPLY' : 'dry run',
          products: plan.products.map((p) => {
            const row = products.find((r) => r.id === p.id);
            return {
              product: `${p.slug} (${p.sku})`,
              category: `${row.category} -> ${TARGET_CATEGORY}`,
              variants: plan.variants.filter((v) => v.productId === p.id).length,
              colours: plan.values.filter((v) => v.optionId === stableId('option', p.id, COLOUR_OPTION.key)).length,
              collections: plan.links.filter((l) => l.productId === p.id).length,
            };
          }),
          willReplace: before,
          willWrite: {
            options: plan.options.length,
            optionValues: plan.values.length,
            variants: plan.variants.length,
            collections: plan.collections.length,
            productCollectionLinks: plan.links.length,
          },
          exampleVariantSkus: plan.variants.slice(0, 4).map((v) => v.sku),
          exampleCollection: plan.collections[0] && { slug: plan.collections[0].slug, name: plan.collections[0].name, images: plan.collections[0].images.length },
          manifestWarnings: manifest.warnings,
          conflicts,
        },
        null,
        2,
      ),
    );
    if (conflicts.length) throw new Error(`${conflicts.length} conflict(s); nothing written`);
    if (!APPLY) {
      console.log('Dry run only. Re-run with --apply to write.');
      return;
    }

    const now = new Date();
    await db.beginTransaction();
    try {
      await db.query('delete from product_variant_options where variant_id in (select id from product_variants where product_id in (?))', [productIds]);
      await db.query('delete from product_variants where product_id in (?)', [productIds]);
      await db.query('delete from product_option_values where option_id in (select id from product_options where product_id in (?))', [productIds]);
      await db.query('delete from product_options where product_id in (?)', [productIds]);
      await db.query('delete from product_collections where product_id in (?) or collection_id in (?)', [productIds, collectionIds]);
      await db.query('delete from collections where id in (?)', [collectionIds]);

      for (const p of plan.products) {
        await db.query('update products set category_id = ?, images = ?, updated_at = ? where id = ?', [category.id, json(p.images), now, p.id]);
      }
      await db.query('insert into product_options (id, product_id, `key`, label, ui_type, sort_order, created_at, updated_at) values ?', [
        plan.options.map((o) => [o.id, o.productId, o.key, json(o.label), o.uiType, o.sortOrder, now, now]),
      ]);
      await db.query('insert into product_option_values (id, option_id, label, value, hex, swatch_url, sort_order, created_at, updated_at) values ?', [
        plan.values.map((v) => [v.id, v.optionId, json(v.label), v.value.slice(0, 160), null, v.swatchUrl, v.sortOrder, now, now]),
      ]);
      await db.query(
        'insert into product_variants (id, product_id, sku, image_url, thumb_url, images, price, availability, is_default, sort_order, created_at, updated_at) values ?',
        [plan.variants.map((v) => [v.id, v.productId, v.sku, v.imageUrl, v.thumbUrl, json(v.images), null, null, v.isDefault, v.sortOrder, now, now])],
      );
      await db.query('insert into product_variant_options (variant_id, option_value_id, created_at) values ?', [
        plan.variantValues.map((vv) => [vv.variantId, vv.valueId, now]),
      ]);
      // created_at steps by a second (the column keeps whole seconds): the collections list sorts
      // by it, so series and piece order hold and the shared fastener ('~' sorts last) comes last.
      const ordered = [...plan.collections].sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));
      await db.query(
        'insert into collections (id, slug, sku, name, description, image, style, images, gallery_variants, model_url, video_url, height, width, depth, length, material, finish, colors, textures, specs, downloads, price, featured, availability, created_at, updated_at) values ?',
        [
          ordered.map((c, index) => {
            const at = new Date(now.getTime() + index * 1000);
            return [
              c.id, c.slug, null, json(c.name), json(c.description), c.images[0], null, json(c.images), json(c.gallery),
              null, null, 0, 0, 0, 0, null, null, json(c.colors), json([]), json([]), json([]), 0, 0, 'in_stock', at, at,
            ];
          }),
        ],
      );
      await db.query('insert into product_collections (product_id, collection_id, created_at) values ?', [
        plan.links.map((l) => [l.productId, l.collectionId, now]),
      ]);
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    console.log('Done.');
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
