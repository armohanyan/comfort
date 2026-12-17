#!/usr/bin/env node
'use strict';
/**
 * Import the Comfort catalog JSON into a LIVE database that uses comfort-v2's variant matrix
 * (product_options / product_option_values / product_variants / product_variant_options).
 *
 *   node import-variants.cjs <comfort-catalog.json>            # dry run: prints the plan
 *   node import-variants.cjs <comfort-catalog.json> --apply    # writes, in one transaction
 *
 * Connection: MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE.
 *
 * Unlike the local seeder this never empties tables:
 * - categories are not changed (products attach to existing categories by slug);
 * - it removes only rows created by an earlier run of this script or of
 *   import-product-types.cjs (same deterministic ids), then inserts the catalog;
 * - existing rows with the same slug/SKU that it did not create abort the run.
 */
const crypto = require('crypto');
const path = require('path');

const [, , dataPath, ...flags] = process.argv;
const APPLY = flags.includes('--apply');
if (!dataPath) {
  console.error('usage: node import-variants.cjs <comfort-catalog.json> [--apply]');
  process.exit(1);
}

function loadMysql() {
  for (const candidate of [process.env.MYSQL2_PATH, path.resolve(process.cwd(), 'node_modules/mysql2/promise'), 'mysql2/promise']) {
    if (!candidate) continue;
    try {
      return require(candidate);
    } catch {
      /* next */
    }
  }
  throw new Error('mysql2 not found: run from the app server folder or set MYSQL2_PATH');
}

// Same namespace as import-product-types.cjs so ids line up across both formats.
const NAMESPACE = 'comfort-catalog-types';
function stableId(...parts) {
  const hex = crypto.createHash('sha1').update([NAMESPACE, ...parts].join('|')).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const json = (value) => JSON.stringify(value ?? null);
const loc = (v) => ({ en: v?.en ?? '', ru: v?.ru ?? '', am: v?.am ?? '' });

function specRows(item) {
  return item.specs.map((spec) => {
    const value = spec.value.en || spec.value.ru || spec.value.am;
    return {
      key: spec.key,
      label: loc(spec.label),
      value,
      valueLocalized: { en: value, ru: spec.value.ru || value, am: spec.value.am || value },
    };
  });
}

function buildRows(data) {
  const products = data.products.map((p) => ({ ...p, id: stableId('product', p.no) }));
  const options = [];
  const optionValues = [];
  const variants = [];
  const variantOptions = [];
  for (const p of products) {
    const valueIds = new Map();
    p.options.forEach((option, optionIndex) => {
      const optionId = stableId('option', p.no, option.key);
      options.push({ id: optionId, productId: p.id, key: option.key, label: loc(option.label), sortOrder: optionIndex });
      const ids = new Map();
      option.values.forEach((value, valueIndex) => {
        const id = stableId('value', p.no, option.key, value.en);
        ids.set(value.en, id);
        optionValues.push({ id, optionId, label: loc(value), value: value.en.slice(0, 160), sortOrder: valueIndex });
      });
      valueIds.set(option.key, ids);
    });
    if (p.options.length === 0) continue; // a single code is the product itself
    p.variants.forEach((variant, index) => {
      const id = stableId('variant', p.no, variant.sku);
      variants.push({ id, productId: p.id, sku: variant.sku.slice(0, 80), isDefault: variant.isDefault ? 1 : 0, sortOrder: index });
      for (const [key, value] of Object.entries(variant.options)) {
        const valueId = valueIds.get(key)?.get(value);
        if (valueId) variantOptions.push({ variantId: id, valueId });
      }
    });
  }
  const collections = data.collections.map((c) => {
    const specs = specRows(c);
    if (c.codes.length > 1) {
      const codes = [...new Set(c.codes.map((code) => code.replace(/ \(\d+\)$/, '')))].join(' / ');
      specs.push({ key: 'codes', label: { en: 'Codes', ru: 'Коды', am: 'Կոդեր' }, value: codes, valueLocalized: { en: codes, ru: codes, am: codes } });
    }
    return { ...c, id: stableId('collection', c.no), specs };
  });
  // Ids of child products written by import-product-types.cjs (removed when switching format).
  const typeIds = data.products.flatMap((p) => (p.codes.length > 1 ? p.variants.map((v) => stableId('type', p.no, v.sku)) : []));
  return { products, options, optionValues, variants, variantOptions, collections, typeIds };
}

async function main() {
  const data = require(path.resolve(dataPath));
  const rows = buildRows(data);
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
    const [tables] = await db.query('show tables');
    const names = new Set(tables.map((t) => Object.values(t)[0]));
    const missing = ['product_options', 'product_option_values', 'product_variants', 'product_variant_options'].filter((t) => !names.has(t));
    if (missing.length) throw new Error(`${dbName} is missing ${missing.join(', ')}: create the variant tables first`);

    const [categories] = await db.query('select id, slug from categories');
    const categoryId = new Map(categories.map((c) => [c.slug, c.id]));
    const missingCategories = [...new Set(rows.products.map((p) => p.categorySlug))].filter((s) => !categoryId.has(s));
    if (missingCategories.length) throw new Error(`categories missing in ${dbName}: ${missingCategories.join(', ')}`);

    const ours = new Set([...rows.products.map((p) => p.id), ...rows.typeIds]);
    const ourCollections = new Set(rows.collections.map((c) => c.id));
    const [existing] = await db.query('select id, slug, sku from products');
    const [existingCollections] = await db.query('select id, slug, sku from collections');
    const [existingVariants] = await db.query('select id, sku, product_id from product_variants');
    const conflicts = [];
    for (const p of rows.products) {
      for (const hit of existing.filter((e) => (e.slug === p.slug || e.sku === p.sku) && !ours.has(e.id))) {
        conflicts.push(`product ${p.slug} / ${p.sku} clashes with ${hit.slug} / ${hit.sku}`);
      }
    }
    for (const c of rows.collections) {
      for (const hit of existingCollections.filter((e) => (e.slug === c.slug || (e.sku && e.sku === c.sku)) && !ourCollections.has(e.id))) {
        conflicts.push(`collection ${c.slug} / ${c.sku} clashes with ${hit.slug} / ${hit.sku}`);
      }
    }
    const ourProductIds = new Set(rows.products.map((p) => p.id));
    for (const v of rows.variants) {
      for (const hit of existingVariants.filter((e) => e.sku === v.sku && !ourProductIds.has(e.product_id))) {
        conflicts.push(`variant SKU ${v.sku} already used by product ${hit.product_id}`);
      }
    }
    // Re-running deletes and re-creates every catalog product with its options/variants. Products
    // that another import has since extended (import-shockproof.cjs: colour variants, photos and
    // set links) would lose that work, so stop unless --force (then re-run that import after).
    const [foreignLinks] = await db.query(
      'select distinct p.slug from product_collections pc join products p on p.id = pc.product_id where pc.product_id in (?) and pc.collection_id not in (?)',
      [[...ourProductIds], [...ourCollections, '__none__']],
    );
    if (foreignLinks.length && !flags.includes('--force')) {
      conflicts.push(
        `products changed by another import (e.g. import-shockproof.cjs): ${foreignLinks.map((r) => r.slug).join(', ')}; ` +
          're-running would wipe their variants and set links. Use --force only if you re-run that import afterwards.',
      );
    }

    console.log(
      JSON.stringify(
        {
          database: dbName,
          mode: APPLY ? 'APPLY' : 'dry run',
          willRemoveRowsFromEarlierImport: {
            childProductsFromTypesFormat: existing.filter((e) => rows.typeIds.includes(e.id)).length,
            products: existing.filter((e) => ourProductIds.has(e.id)).length,
            collections: existingCollections.filter((e) => ourCollections.has(e.id)).length,
          },
          willWrite: {
            products: rows.products.length,
            options: rows.options.length,
            optionValues: rows.optionValues.length,
            variants: rows.variants.length,
            collections: 0,
          },
          categoriesChanged: 0,
          otherRowsLeftUntouched: {
            products: existing.filter((e) => !ours.has(e.id)).map((e) => `${e.slug} (${e.sku})`),
            collections: existingCollections.filter((e) => !ourCollections.has(e.id)).map((e) => e.slug),
          },
          conflicts,
        },
        null,
        2,
      ),
    );
    if (conflicts.length) throw new Error(`${conflicts.length} conflict(s); nothing written`);
    if (!APPLY) return;

    const now = new Date();
    const productIds = rows.products.map((p) => p.id);
    await db.beginTransaction();
    try {
      // Earlier import (either format): child products first, then roots; options/variants cascade or are removed explicitly.
      if (rows.typeIds.length) await db.query('delete from products where id in (?)', [rows.typeIds]);
      await db.query('delete from product_variant_options where variant_id in (select id from product_variants where product_id in (?))', [productIds]);
      await db.query('delete from product_variants where product_id in (?)', [productIds]);
      await db.query('delete from product_option_values where option_id in (select id from product_options where product_id in (?))', [productIds]);
      await db.query('delete from product_options where product_id in (?)', [productIds]);
      await db.query('delete from product_collections where product_id in (?)', [productIds]);
      await db.query('delete from products where id in (?)', [productIds]);
      await db.query('delete from collections where id in (?)', [rows.collections.map((c) => c.id)]);

      await db.query(
        'insert into products (id, slug, sku, name, description, category_id, collection_id, images, model_url, video_url, height, width, depth, length, material, finish, colors, gallery_variants, textures, specs, downloads, price, featured, availability, created_at, updated_at) values ?',
        [
          rows.products.map((p) => [
            p.id, p.slug, p.sku, json(loc(p.name)), json(loc(p.description)), categoryId.get(p.categorySlug), null,
            json(p.images), null, null, 0, 0, 0, 0, null, null, json([]), json([]), json([]), json(specRows(p)), json([]),
            0, 0, 'in_stock', now, now,
          ]),
        ],
      );
      if (rows.options.length) {
        await db.query('insert into product_options (id, product_id, `key`, label, ui_type, sort_order, created_at, updated_at) values ?', [
          rows.options.map((o) => [o.id, o.productId, o.key, json(o.label), 'buttons', o.sortOrder, now, now]),
        ]);
        await db.query('insert into product_option_values (id, option_id, label, value, hex, swatch_url, sort_order, created_at, updated_at) values ?', [
          rows.optionValues.map((v) => [v.id, v.optionId, json(v.label), v.value, null, null, v.sortOrder, now, now]),
        ]);
      }
      if (rows.variants.length) {
        await db.query(
          'insert into product_variants (id, product_id, sku, image_url, thumb_url, images, price, availability, is_default, sort_order, created_at, updated_at) values ?',
          [rows.variants.map((v) => [v.id, v.productId, v.sku, null, null, null, null, null, v.isDefault, v.sortOrder, now, now])],
        );
        await db.query('insert into product_variant_options (variant_id, option_value_id, created_at) values ?', [
          rows.variantOptions.map((vo) => [vo.variantId, vo.valueId, now]),
        ]);
      }
      // Interior accessories are not collections any more (collections are the per-colour sets of
      // import-shockproof.cjs): their old rows are removed above and nothing is inserted.
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    const [[counts]] = await db.query(
      'select (select count(*) from products) products, (select count(*) from product_variants) variants, (select count(*) from product_options) options, (select count(*) from collections) collections',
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
