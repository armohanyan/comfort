#!/usr/bin/env node
'use strict';
/**
 * Put the shockproof skirting-board series in display order on their category page:
 * Classic, System, Modern, UNI, Avant-Garde, Retro.
 *
 *   node server/scripts/catalog-import/order-shockproof.cjs            # dry run: prints the plan
 *   node server/scripts/catalog-import/order-shockproof.cjs --apply    # writes, in one transaction
 *
 * Products have no sort column; lists sort by created_at DESC (then id). So the series get
 * created_at one second apart (the column keeps whole seconds), just above the newest other
 * product in the category, which keeps them ahead of it and leaves everything else alone.
 * Running it again gives the same result.
 * Connection: MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE.
 */
const path = require('path');

const APPLY = process.argv.includes('--apply');
const TARGET_CATEGORY = 'skirting-boards-shockproof-skirting-boards';

/** Display order, first to last (found by SKU, else by slug, as in import-shockproof.cjs). */
const ORDER = [
  { sku: 'CMF-066', slug: 'classic-skirting-boards' },
  { sku: 'CMF-069', slug: 'system-skirting-boards' },
  { sku: 'CMF-067', slug: 'modern-skirting-boards' },
  { sku: 'CMF-070', slug: 'uni-skirting-boards' },
  { sku: 'CMF-065', slug: 'avant-garde-skirting-boards' },
  { sku: 'CMF-068', slug: 'retro-skirting-boards' },
];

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

async function main() {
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

    const [rows] = await db.query('select id, slug, sku, category_id, created_at from products where sku in (?) or slug in (?)', [
      ORDER.map((o) => o.sku),
      ORDER.map((o) => o.slug),
    ]);
    const missing = [];
    const series = ORDER.map((o) => {
      const row = rows.find((r) => r.sku === o.sku) || rows.find((r) => r.slug === o.slug);
      if (!row) missing.push(`${o.sku} / ${o.slug}`);
      return row;
    });
    if (missing.length) throw new Error(`products not found in ${dbName}: ${missing.join(', ')}`);
    const elsewhere = series.filter((r) => r.category_id !== category.id);
    if (elsewhere.length) throw new Error(`not in ${TARGET_CATEGORY}: ${elsewhere.map((r) => r.slug).join(', ')} (run import-shockproof.cjs first)`);

    const ids = series.map((r) => r.id);
    const [[{ base }]] = await db.query(
      'select coalesce((select max(created_at) from products where category_id = ? and id not in (?)), (select min(created_at) from products where id in (?))) as base',
      [category.id, ids, ids],
    );
    // First in ORDER gets the newest time, so it lists first.
    const plan = series.map((r, index) => ({
      id: r.id,
      product: `${r.slug} (${r.sku})`,
      from: r.created_at,
      to: new Date(new Date(base).getTime() + (series.length - index) * 1000),
    }));

    console.log(JSON.stringify({ database: dbName, mode: APPLY ? 'APPLY' : 'dry run', plan: plan.map(({ id, ...rest }) => rest) }, null, 2));
    if (!APPLY) {
      console.log('Dry run only. Re-run with --apply to write.');
      return;
    }

    await db.beginTransaction();
    try {
      for (const p of plan) {
        await db.query('update products set created_at = ? where id = ?', [p.to, p.id]);
      }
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
