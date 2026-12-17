#!/usr/bin/env node
'use strict';
/**
 * Import the 34 interior accessories (paint trays, cable trunking, dowels, plaster corners, tile
 * clips, …) from comfort-catalog.json as PRODUCTS in their own top-level category.
 * (They used to be collections; collections are now the skirting-board set pieces.)
 *
 *   node import-interior-accessories.cjs <comfort-catalog.json>            # dry run: prints the plan
 *   node import-interior-accessories.cjs <comfort-catalog.json> --apply    # writes, in one transaction
 *
 * Connection: MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE.
 *
 * Touches nothing else: creates the "interior-accessories" category if it is missing, and
 * inserts the accessories with their options/variants. Re-running replaces only rows it created
 * (deterministic ids); existing rows with the same slug/SKU abort the run.
 */
const crypto = require('crypto');
const path = require('path');

const [, , dataPath, ...flags] = process.argv;
const APPLY = flags.includes('--apply');
if (!dataPath) {
  console.error('usage: node import-interior-accessories.cjs <comfort-catalog.json> [--apply]');
  process.exit(1);
}

function loadMysql() {
  for (const candidate of [process.env.MYSQL2_PATH, path.resolve(process.cwd(), 'node_modules/mysql2/promise'), path.join(__dirname, '..', '..', 'node_modules/mysql2/promise'), 'mysql2/promise']) {
    if (!candidate) continue;
    try {
      return require(candidate);
    } catch {
      /* next */
    }
  }
  throw new Error('mysql2 not found: run from the app server folder or set MYSQL2_PATH');
}

const NAMESPACE = 'comfort-interior-accessories';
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
  if (!Array.isArray(data.accessories) || !data.accessoryCategory) {
    throw new Error('comfort-catalog.json has no "accessories": re-run parse_catalog.py');
  }
  const category = { ...data.accessoryCategory, id: stableId('category', data.accessoryCategory.slug) };
  const products = data.accessories.map((a) => ({ ...a, id: stableId('product', a.no) }));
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
    if (p.options.length === 0) continue;
    p.variants.forEach((variant, index) => {
      const id = stableId('variant', p.no, variant.sku);
      variants.push({ id, productId: p.id, sku: variant.sku.slice(0, 80), isDefault: variant.isDefault ? 1 : 0, sortOrder: index });
      for (const [key, value] of Object.entries(variant.options)) {
        const valueId = valueIds.get(key)?.get(value);
        if (valueId) variantOptions.push({ variantId: id, valueId });
      }
    });
  }
  return { category, products, options, optionValues, variants, variantOptions };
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
    const [[existingCategory]] = await db.query('select id from categories where slug = ?', [rows.category.slug]);
    const categoryId = existingCategory?.id ?? rows.category.id;

    const ourIds = new Set(rows.products.map((p) => p.id));
    const [existing] = await db.query('select id, slug, sku from products');
    const [existingVariants] = await db.query('select sku, product_id from product_variants');
    const conflicts = [];
    for (const p of rows.products) {
      for (const hit of existing.filter((e) => (e.slug === p.slug || e.sku === p.sku) && !ourIds.has(e.id))) {
        conflicts.push(`product ${p.slug} / ${p.sku} clashes with ${hit.slug} / ${hit.sku}`);
      }
    }
    for (const v of rows.variants) {
      for (const hit of existingVariants.filter((e) => e.sku === v.sku && !ourIds.has(e.product_id))) {
        conflicts.push(`variant SKU ${v.sku} already used by product ${hit.product_id}`);
      }
    }

    console.log(
      JSON.stringify(
        {
          database: dbName,
          mode: APPLY ? 'APPLY' : 'dry run',
          category: existingCategory ? `${rows.category.slug} (exists, unchanged)` : `${rows.category.slug} (will be created)`,
          replacingRowsFromEarlierRun: existing.filter((e) => ourIds.has(e.id)).length,
          willWrite: {
            products: rows.products.length,
            options: rows.options.length,
            optionValues: rows.optionValues.length,
            variants: rows.variants.length,
          },
          otherProductsLeftUntouched: existing.filter((e) => !ourIds.has(e.id)).length,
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
    const productIds = rows.products.map((p) => p.id);
    await db.beginTransaction();
    try {
      if (!existingCategory) {
        await db.query(
          'insert into categories (id, slug, name, description, image, parent_id, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)',
          [categoryId, rows.category.slug, json(loc(rows.category.name)), json(loc(rows.category.description)), null, null, now, now],
        );
      }
      await db.query('delete from product_variant_options where variant_id in (select id from product_variants where product_id in (?))', [productIds]);
      await db.query('delete from product_variants where product_id in (?)', [productIds]);
      await db.query('delete from product_option_values where option_id in (select id from product_options where product_id in (?))', [productIds]);
      await db.query('delete from product_options where product_id in (?)', [productIds]);
      await db.query('delete from product_collections where product_id in (?)', [productIds]);
      await db.query('delete from products where id in (?)', [productIds]);

      await db.query(
        'insert into products (id, slug, sku, name, description, category_id, collection_id, images, model_url, video_url, height, width, depth, length, material, finish, colors, gallery_variants, textures, specs, downloads, price, featured, availability, created_at, updated_at) values ?',
        [
          rows.products.map((p) => [
            p.id, p.slug, p.sku, json(loc(p.name)), json(loc(p.description)), categoryId, null,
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
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    const [[counts]] = await db.query(
      'select (select count(*) from products p join categories c on c.id = p.category_id where c.slug = ?) accessories, (select count(*) from products) products',
      [rows.category.slug],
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
