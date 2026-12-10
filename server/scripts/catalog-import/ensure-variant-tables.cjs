#!/usr/bin/env node
'use strict';
/**
 * Recreate the variant-matrix tables if they are missing.
 *
 * A database that ran armohanyan/comfort's "product-types-and-drop-variant-matrix"
 * migration still lists 20260920180000-product-variant-matrix as applied, so
 * `db:migrate` will not recreate the tables comfort-v2 needs. This runs that
 * migration's `up` once, only when none of its tables exist.
 *
 *   node scripts/catalog-import/ensure-variant-tables.cjs          # check only
 *   node scripts/catalog-import/ensure-variant-tables.cjs --apply  # create them
 *
 * Run from the server folder; connection comes from MYSQL_* (server/.env is loaded).
 */
const path = require('path');

// Resolve packages from the app's server folder (cwd), so the script can live anywhere.
require(path.resolve(process.cwd(), 'node_modules/dotenv')).config({ path: path.resolve(process.cwd(), '.env') });
const { Sequelize } = require(path.resolve(process.cwd(), 'node_modules/sequelize'));
const migration = require(path.resolve(process.cwd(), 'migrations/20260920180000-product-variant-matrix.js'));

const TABLES = ['product_options', 'product_option_values', 'product_variants', 'product_variant_options'];

(async () => {
  const sequelize = new Sequelize(process.env.MYSQL_DATABASE, process.env.MYSQL_USER, process.env.MYSQL_PASSWORD, {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    dialect: 'mysql',
    logging: false,
  });
  try {
    const qi = sequelize.getQueryInterface();
    const existing = new Set((await qi.showAllTables()).map((t) => String(typeof t === 'string' ? t : t.tableName).toLowerCase()));
    const present = TABLES.filter((t) => existing.has(t));
    console.log(`database ${process.env.MYSQL_DATABASE}: present ${present.length}/${TABLES.length} variant tables`);
    if (present.length === TABLES.length) return console.log('nothing to do');
    if (present.length > 0) throw new Error(`only some variant tables exist (${present.join(', ')}); fix by hand`);
    if (!process.argv.includes('--apply')) return console.log('would create:', TABLES.join(', '));
    await migration.up(qi, Sequelize);
    console.log('created:', TABLES.join(', '));
  } finally {
    await sequelize.close();
  }
})().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
