#!/usr/bin/env node
'use strict';
/**
 * Import the Comfort catalog JSON into a database that uses the "product types" schema
 * (products.parent_product_id; no product_variants tables) — the schema new.comfort.am runs.
 *
 *   node import-product-types.cjs <comfort-catalog.json>            # dry run: prints the plan
 *   node import-product-types.cjs <comfort-catalog.json> --apply    # writes, in one transaction
 *
 * Connection comes from MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE.
 *
 * - Categories are NOT changed: products attach to existing categories by slug.
 * - Each product becomes a root product; with several codes, every code becomes a type
 *   (child product) with its own SKU (= code) and its own specs.
 * - Accessories become collections.
 * - Ids are deterministic, so re-running replaces only rows this script created.
 * - Existing rows with the same slug/SKU that this script did not create abort the run.
 */
const crypto = require('crypto');
const path = require('path');

const [, , dataPath, ...flags] = process.argv;
const APPLY = flags.includes('--apply');
if (!dataPath) {
  console.error('usage: node import-product-types.cjs <comfort-catalog.json> [--apply]');
  process.exit(1);
}

// mysql2 from the app's server/node_modules (or a local install).
function loadMysql() {
  const candidates = [
    process.env.MYSQL2_PATH,
    path.resolve(process.cwd(), 'node_modules/mysql2/promise'),
    'mysql2/promise',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      /* try next */
    }
  }
  throw new Error('mysql2 not found: run from the app server folder or set MYSQL2_PATH');
}

const NAMESPACE = 'comfort-catalog-types';
function stableId(...parts) {
  const hex = crypto.createHash('sha1').update([NAMESPACE, ...parts].join('|')).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const slugify = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const json = (value) => JSON.stringify(value ?? null);
const loc = (v) => ({ en: v?.en ?? '', ru: v?.ru ?? '', am: v?.am ?? '' });
const CODE_LABEL = { am: 'Կոդ', ru: 'Код', en: 'Code' };

/** Spec row: English `value` (what the site renders today) plus all translations. */
function specRow(key, label, value) {
  const v = loc(value);
  const plain = v.en || v.ru || v.am;
  return {
    key,
    label: loc(label),
    value: plain,
    valueLocalized: { en: plain, ru: v.ru || plain, am: v.am || plain },
  };
}

function buildRows(data) {
  const roots = [];
  const types = [];
  const usedSlugs = new Set();
  const usedSkus = new Set();
  const uniqueSlug = (base) => {
    let slug = base || 'item';
    for (let n = 2; usedSlugs.has(slug); n += 1) slug = `${base}-${n}`;
    usedSlugs.add(slug);
    return slug;
  };
  const uniqueSku = (base) => {
    let sku = String(base).slice(0, 80);
    for (let n = 2; usedSkus.has(sku); n += 1) sku = `${String(base).slice(0, 74)} (${n})`;
    usedSkus.add(sku);
    return sku;
  };

  for (const p of data.products) {
    const rootId = stableId('product', p.no);
    const multi = p.codes.length > 1;
    const rootSlug = uniqueSlug(p.slug);
    // Multi-code roots show only what every code shares; single-code products show everything.
    const rootSpecs = p.specs.filter((s) => !(multi && s.variesByCode)).map((s) => specRow(s.key, s.label, s.value));
    roots.push({
      no: p.no,
      id: rootId,
      slug: rootSlug,
      sku: uniqueSku(multi ? `CMF-${String(p.no).padStart(3, '0')}` : p.sku),
      name: loc(p.name),
      description: loc(p.description),
      categorySlug: p.categorySlug,
      images: p.images,
      specs: rootSpecs,
    });
    if (!multi) continue;

    // Labels for every parameter key (constant, varying and option parameters).
    const labels = new Map();
    for (const s of p.specs) labels.set(s.key, s.label);
    for (const o of p.options) labels.set(o.key, o.label);

    p.variants.forEach((variant, index) => {
      // Button label: the values that tell this code apart (localized), else the code itself.
      const parts = p.options
        .filter((o) => o.key !== 'code')
        .map((o) => o.values.find((v) => v.en === variant.options[o.key]))
        .filter(Boolean);
      const label = parts.length
        ? {
            en: parts.map((v) => v.en).join(' · '),
            ru: parts.map((v) => v.ru || v.en).join(' · '),
            am: parts.map((v) => v.am || v.en).join(' · '),
          }
        : { en: variant.code, ru: variant.code, am: variant.code };
      const specs = [
        specRow('code', CODE_LABEL, { en: variant.code, ru: variant.code, am: variant.code }),
        ...Object.entries(variant.params).map(([key, value]) => specRow(key, labels.get(key) || { en: key }, value)),
      ];
      types.push({
        no: p.no,
        id: stableId('type', p.no, variant.sku),
        parentId: rootId,
        slug: uniqueSlug(`${rootSlug}-${slugify(label.en) || `type-${index + 1}`}`),
        sku: uniqueSku(variant.code),
        name: label,
        description: loc(p.description),
        categorySlug: p.categorySlug,
        images: p.images,
        specs,
      });
    });
  }

  const collectionSlugs = new Set();
  const collectionSkus = new Set();
  const collections = data.collections.map((c) => {
    let slug = c.slug;
    for (let n = 2; collectionSlugs.has(slug); n += 1) slug = `${c.slug}-${n}`;
    collectionSlugs.add(slug);
    let sku = c.sku;
    for (let n = 2; collectionSkus.has(sku); n += 1) sku = `${c.sku} (${n})`;
    collectionSkus.add(sku);
    const specs = c.specs.map((s) => specRow(s.key, s.label, s.value));
    if (c.codes.length > 1) {
      const codes = [...new Set(c.codes.map((code) => code.replace(/ \(\d+\)$/, '')))].join(' / ');
      specs.push(specRow('codes', { en: 'Codes', ru: 'Коды', am: 'Կոդեր' }, { en: codes, ru: codes, am: codes }));
    }
    return {
      no: c.no,
      id: stableId('collection', c.no),
      slug,
      sku,
      name: loc(c.name),
      description: loc(c.description),
      image: c.images[0] ?? null,
      images: c.images,
      specs,
    };
  });
  return { roots, types, collections };
}

async function main() {
  const data = require(path.resolve(dataPath));
  const { roots, types, collections } = buildRows(data);
  const mysql = loadMysql();
  const db = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'utf8mb4',
  });

  try {
    const [[{ dbName }]] = await db.query('select database() as dbName');
    const [productCols] = await db.query(
      "select column_name as c from information_schema.columns where table_schema = database() and table_name = 'products'",
    );
    if (!productCols.some((r) => (r.c || r.COLUMN_NAME) === 'parent_product_id')) {
      throw new Error(`${dbName}.products has no parent_product_id: this script is for the product-types schema`);
    }

    const [categories] = await db.query('select id, slug from categories');
    const categoryId = new Map(categories.map((c) => [c.slug, c.id]));
    const missingCategories = [...new Set([...roots, ...types].map((r) => r.categorySlug))].filter((s) => !categoryId.has(s));
    if (missingCategories.length) throw new Error(`categories missing in ${dbName}: ${missingCategories.join(', ')}`);

    const ourProductIds = new Set([...roots, ...types].map((r) => r.id));
    const ourCollectionIds = new Set(collections.map((c) => c.id));
    const [existingProducts] = await db.query('select id, slug, sku from products');
    const [existingCollections] = await db.query('select id, slug, sku from collections');
    const conflicts = [];
    const productBySlug = new Map(existingProducts.map((r) => [r.slug, r]));
    const productBySku = new Map(existingProducts.map((r) => [r.sku, r]));
    for (const row of [...roots, ...types]) {
      for (const hit of [productBySlug.get(row.slug), productBySku.get(row.sku)]) {
        if (hit && !ourProductIds.has(hit.id)) conflicts.push(`product ${row.slug} / ${row.sku} clashes with existing ${hit.slug} / ${hit.sku}`);
      }
    }
    const collectionBySlug = new Map(existingCollections.map((r) => [r.slug, r]));
    const collectionBySku = new Map(existingCollections.filter((r) => r.sku).map((r) => [r.sku, r]));
    for (const row of collections) {
      for (const hit of [collectionBySlug.get(row.slug), collectionBySku.get(row.sku)]) {
        if (hit && !ourCollectionIds.has(hit.id)) conflicts.push(`collection ${row.slug} / ${row.sku} clashes with existing ${hit.slug} / ${hit.sku}`);
      }
    }
    const replacing = {
      products: existingProducts.filter((r) => ourProductIds.has(r.id)).length,
      collections: existingCollections.filter((r) => ourCollectionIds.has(r.id)).length,
    };
    const untouched = {
      products: existingProducts.filter((r) => !ourProductIds.has(r.id)).map((r) => `${r.slug} (${r.sku})`),
      collections: existingCollections.filter((r) => !ourCollectionIds.has(r.id)).map((r) => `${r.slug} (${r.sku})`),
    };

    console.log(
      JSON.stringify(
        {
          database: dbName,
          mode: APPLY ? 'APPLY' : 'dry run',
          willWrite: { rootProducts: roots.length, productTypes: types.length, collections: collections.length },
          replacingRowsFromEarlierRun: replacing,
          categoriesChanged: 0,
          existingRowsLeftUntouched: untouched,
          conflicts,
          sample: {
            root: { slug: roots[0].slug, sku: roots[0].sku, category: roots[0].categorySlug },
            type: types[0] && { slug: types[0].slug, sku: types[0].sku, name: types[0].name.en },
          },
        },
        null,
        2,
      ),
    );
    if (conflicts.length) throw new Error(`${conflicts.length} conflict(s); nothing written`);
    if (!APPLY) return;

    const now = new Date();
    const productRow = (r, parentId) => [
      r.id, r.slug, r.sku, json(r.name), json(r.description), categoryId.get(r.categorySlug), null, parentId,
      json(r.images), null, null, 0, 0, 0, 0, null, null, json([]), json([]), json([]), json(r.specs), json([]),
      0, 0, 'in_stock', now, now,
    ];
    const productColumns =
      '(id, slug, sku, name, description, category_id, collection_id, parent_product_id, images, model_url, video_url, height, width, depth, length, material, finish, colors, gallery_variants, textures, specs, downloads, price, featured, availability, created_at, updated_at)';

    await db.beginTransaction();
    try {
      // Re-run: remove only rows this script created before (types first, then roots).
      if (types.length) await db.query('delete from products where id in (?)', [types.map((t) => t.id)]);
      await db.query('delete from products where id in (?)', [roots.map((r) => r.id)]);
      await db.query('delete from collections where id in (?)', [collections.map((c) => c.id)]);

      await db.query(`insert into products ${productColumns} values ?`, [roots.map((r) => productRow(r, null))]);
      if (types.length) await db.query(`insert into products ${productColumns} values ?`, [types.map((t) => productRow(t, t.parentId))]);
      await db.query(
        'insert into collections (id, slug, sku, name, description, image, style, images, gallery_variants, model_url, video_url, height, width, depth, length, material, finish, colors, textures, specs, downloads, price, featured, availability, created_at, updated_at) values ?',
        [
          collections.map((c) => [
            c.id, c.slug, c.sku, json(c.name), json(c.description), c.image, null, json(c.images), json([]), null, null,
            0, 0, 0, 0, null, null, json([]), json([]), json(c.specs), json([]), 0, 0, 'in_stock', now, now,
          ]),
        ],
      );
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    const [[counts]] = await db.query(
      'select (select count(*) from products where parent_product_id is null) roots, (select count(*) from products where parent_product_id is not null) types, (select count(*) from collections) collections',
    );
    console.log('Done. Database now has:', counts);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
