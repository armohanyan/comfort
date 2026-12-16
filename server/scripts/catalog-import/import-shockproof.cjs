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
 * - one collection per colour holds that colour's set pieces (plus the series' fasteners),
 *   is linked to the series product, and carries the colour so the product page can show
 *   the set of the colour being viewed.
 * Re-running replaces only rows it created (deterministic ids).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const uploadsArg = process.argv.find((a) => a.startsWith('--uploads='));
const UPLOADS = path.resolve(uploadsArg ? uploadsArg.slice('--uploads='.length) : path.join(__dirname, '..', '..', 'uploads'));
const MANIFEST = path.join(__dirname, '..', '..', 'data', 'catalog-import', 'shockproof-manifest.json');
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

/** White is the only colour name that is translated; decor names stay as printed on the product. */
function colourLabel(colour) {
  if (colour.key === '001') return { am: `${WHITE.am} 001`, ru: `${WHITE.ru} 001`, en: `${WHITE.en} 001` };
  return { am: colour.name, ru: colour.name, en: colour.name };
}

function buildPlan(manifest, products) {
  const plan = { products: [], options: [], values: [], variants: [], variantValues: [], collections: [], links: [], missing: [] };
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

      if (colour.setPieces.length === 0) return;
      const collectionId = stableId('set', product.id, colour.key);
      const pieces = [...[...colour.setPieces].sort((a, b) => a.piece - b.piece), ...series.fasteners];
      // The detail page shows extra photos through gallery_variants; empty names keep the title as is.
      const gallery = pieces.map((p, index) => ({
        id: stableId('set-photo', product.id, colour.key, index),
        name: { am: '', ru: '', en: '' },
        thumbUrl: p.thumb,
        imageUrl: p.image,
      }));
      plan.collections.push({
        id: collectionId,
        slug: `${slugify(cfg.name.en)}-${slugify(colour.name)}-collection`,
        name: {
          am: `${cfg.name.am} ${label.am} հավաքածու`,
          ru: `Коллекция ${cfg.name.ru} ${label.ru}`,
          en: `${cfg.name.en} ${label.en} collection`,
        },
        description: {
          am: `Համապատասխան դետալներ «${cfg.name.am}» շրիշակի համար՝ ${label.am} գույնով։`,
          ru: `Комплектующие для плинтуса «${cfg.name.ru}» в цвете ${label.ru}.`,
          en: `Matching pieces for the ${cfg.name.en} skirting board in ${label.en}.`,
        },
        images: pieces.map((p) => p.image),
        gallery,
        // The product page shows the set whose colour matches the viewed variant (option value `value`).
        colors: [{ id: colour.name, name: label, hex: '' }],
        sortKey: `${series.slug}|${String(colourIndex).padStart(3, '0')}`,
      });
      plan.links.push({ productId: product.id, collectionId });
    });
  }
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
    const collectionIds = plan.collections.map((c) => c.id);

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
      // created_at steps by a millisecond: the collections list sorts by it, so series and colour order hold.
      const ordered = [...plan.collections].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
      await db.query(
        'insert into collections (id, slug, sku, name, description, image, style, images, gallery_variants, model_url, video_url, height, width, depth, length, material, finish, colors, textures, specs, downloads, price, featured, availability, created_at, updated_at) values ?',
        [
          ordered.map((c, index) => {
            const at = new Date(now.getTime() + index);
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
