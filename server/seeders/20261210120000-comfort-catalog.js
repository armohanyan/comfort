'use strict';
/**
 * Real Comfort catalog from "Comfort каталог и характеристики.xlsx", for the LOCAL database.
 *
 * Data comes from data/catalog-import/comfort-catalog.json, built by
 *   python -X utf8 server/scripts/catalog-import/parse_catalog.py "<xlsx>"
 *
 * Run only this seeder:
 *   npx sequelize-cli db:seed --seed 20261210120000-comfort-catalog.js
 * Undo:
 *   npx sequelize-cli db:seed:undo --seed 20261210120000-comfort-catalog.js
 *
 * It replaces the catalog tables (categories, products, variants/options, collections),
 * so it refuses to run against a non-local database.
 */
const crypto = require('crypto');
const path = require('path');

const DATA = path.resolve(__dirname, '..', 'data', 'catalog-import', 'comfort-catalog.json');
const ID_PREFIX = 'cmf';

/** Deterministic UUID-shaped id, so re-running gives the same ids. */
function stableId(...parts) {
  const hex = crypto.createHash('sha1').update([ID_PREFIX, ...parts].join('|')).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const json = (value) => JSON.stringify(value ?? null);
const loc = (value) => json({ en: value?.en ?? '', ru: value?.ru ?? '', am: value?.am ?? '' });

function assertLocalDatabase() {
  const host = (process.env.MYSQL_HOST || '127.0.0.1').toLowerCase();
  const local = ['127.0.0.1', 'localhost', '::1'].includes(host);
  if (!local || process.env.NODE_ENV === 'production') {
    throw new Error(`comfort-catalog seeder is for the local database only (MYSQL_HOST=${host}).`);
  }
}

/** `value` stays a plain string (admin forms edit it); translations go in `valueLocalized`. */
function specRows(item) {
  return item.specs.map((spec) => {
    const value = spec.value.en || spec.value.ru || spec.value.am;
    return {
      key: spec.key,
      label: { en: spec.label.en, ru: spec.label.ru, am: spec.label.am },
      value,
      valueLocalized: {
        en: value,
        ru: spec.value.ru || value,
        am: spec.value.am || value,
      },
    };
  });
}

const CATALOG_TABLES = [
  'product_variant_options',
  'product_option_values',
  'product_options',
  'product_variants',
  'product_collections',
  'products',
  'collections',
  'categories',
];

module.exports = {
  async up(queryInterface) {
    assertLocalDatabase();
    // eslint-disable-next-line global-require, import/no-dynamic-require
    const data = require(DATA);
    const now = new Date();

    await queryInterface.sequelize.transaction(async (transaction) => {
      const opts = { transaction };
      // The real catalog replaces the demo catalog.
      for (const table of CATALOG_TABLES) {
        await queryInterface.bulkDelete(table, null, opts);
      }

      const categoryId = new Map(data.categories.map((c) => [c.slug, stableId('category', c.slug)]));
      await queryInterface.bulkInsert(
        'categories',
        data.categories.map((c) => ({
          id: categoryId.get(c.slug),
          slug: c.slug,
          name: loc(c.name),
          description: loc(c.description),
          image: c.image,
          parent_id: c.parentSlug ? categoryId.get(c.parentSlug) : null,
          created_at: now,
          updated_at: now,
        })),
        opts,
      );

      await queryInterface.bulkInsert(
        'products',
        data.products.map((p) => ({
          id: stableId('product', p.no),
          slug: p.slug,
          sku: p.sku,
          name: loc(p.name),
          description: loc(p.description),
          category_id: categoryId.get(p.categorySlug),
          collection_id: null,
          images: json(p.images),
          gallery_variants: json([]),
          height: 0,
          width: 0,
          depth: 0,
          length: 0,
          colors: json([]),
          textures: json([]),
          specs: json(specRows(p)),
          downloads: json([]),
          price: 0,
          featured: 0,
          availability: 'in_stock',
          created_at: now,
          updated_at: now,
        })),
        opts,
      );

      const options = [];
      const optionValues = [];
      const variants = [];
      const variantOptions = [];
      for (const p of data.products) {
        const productId = stableId('product', p.no);
        const valueIdByOption = new Map();
        p.options.forEach((option, optionIndex) => {
          const optionId = stableId('option', p.no, option.key);
          options.push({
            id: optionId,
            product_id: productId,
            key: option.key,
            label: loc(option.label),
            ui_type: 'buttons',
            sort_order: optionIndex,
            created_at: now,
            updated_at: now,
          });
          const ids = new Map();
          option.values.forEach((value, valueIndex) => {
            const valueId = stableId('value', p.no, option.key, value.en);
            ids.set(value.en, valueId);
            optionValues.push({
              id: valueId,
              option_id: optionId,
              label: loc(value),
              value: value.en.slice(0, 160),
              hex: null,
              swatch_url: null,
              sort_order: valueIndex,
              created_at: now,
              updated_at: now,
            });
          });
          valueIdByOption.set(option.key, ids);
        });

        // A single code without options needs no variant: the product itself is that item.
        if (p.options.length === 0) continue;
        p.variants.forEach((variant, variantIndex) => {
          const variantId = stableId('variant', p.no, variant.code);
          variants.push({
            id: variantId,
            product_id: productId,
            sku: variant.sku.slice(0, 80),
            image_url: null,
            thumb_url: null,
            images: null,
            price: null,
            availability: null,
            is_default: variant.isDefault ? 1 : 0,
            sort_order: variantIndex,
            created_at: now,
            updated_at: now,
          });
          for (const [key, value] of Object.entries(variant.options)) {
            const valueId = valueIdByOption.get(key)?.get(value);
            if (valueId) variantOptions.push({ variant_id: variantId, option_value_id: valueId, created_at: now });
          }
        });
      }
      if (options.length) await queryInterface.bulkInsert('product_options', options, opts);
      if (optionValues.length) await queryInterface.bulkInsert('product_option_values', optionValues, opts);
      if (variants.length) await queryInterface.bulkInsert('product_variants', variants, opts);
      if (variantOptions.length) await queryInterface.bulkInsert('product_variant_options', variantOptions, opts);

      await queryInterface.bulkInsert(
        'collections',
        data.collections.map((c) => ({
          id: stableId('collection', c.no),
          slug: c.slug,
          sku: c.sku,
          name: loc(c.name),
          description: loc(c.description),
          image: c.images[0] ?? null,
          style: null,
          images: json(c.images),
          gallery_variants: json([]),
          height: 0,
          width: 0,
          depth: 0,
          length: 0,
          colors: json([]),
          textures: json([]),
          specs: json([
            ...specRows(c),
            // Several codes: list them (a single code is already a "Code" spec).
            ...(c.codes.length > 1
              ? [{ key: 'codes', label: { en: 'Codes', ru: 'Коды', am: 'Կոդեր' }, value: c.codes.join(' / ') }]
              : []),
          ]),
          downloads: json([]),
          price: 0,
          featured: 0,
          availability: 'in_stock',
          created_at: now,
          updated_at: now,
        })),
        opts,
      );
    });
  },

  async down(queryInterface) {
    assertLocalDatabase();
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of CATALOG_TABLES) {
        await queryInterface.bulkDelete(table, null, { transaction });
      }
    });
  },
};
