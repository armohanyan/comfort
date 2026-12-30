'use strict';

/**
 * Manual display order for categories, products and collections (accessories), set by
 * drag and drop in the admin. Existing rows are numbered in the order the site showed them
 * before this column existed, so nothing moves on the storefront when it runs:
 *   categories, collections: created_at ASC; products: created_at DESC.
 */
const TABLES = [
  { table: 'categories', order: 'created_at ASC, id ASC' },
  { table: 'collections', order: 'created_at ASC, id ASC' },
  { table: 'products', order: 'created_at DESC, id ASC' },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const { table, order } of TABLES) {
      const columns = await queryInterface.describeTable(table);
      if (columns.sort_order) continue;
      await queryInterface.addColumn(table, 'sort_order', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
      const [rows] = await queryInterface.sequelize.query(`SELECT id FROM ${table} ORDER BY ${order}`);
      for (let start = 0; start < rows.length; start += 500) {
        const chunk = rows.slice(start, start + 500);
        const cases = chunk.map((_, i) => `WHEN ? THEN ${start + i}`).join(' ');
        await queryInterface.sequelize.query(
          `UPDATE ${table} SET sort_order = CASE id ${cases} END WHERE id IN (${chunk.map(() => '?').join(',')})`,
          { replacements: [...chunk.map((row) => row.id), ...chunk.map((row) => row.id)] },
        );
      }
      await queryInterface.addIndex(table, ['sort_order'], { name: `${table}_sort_order` });
    }
  },

  async down(queryInterface) {
    for (const { table } of TABLES) {
      const columns = await queryInterface.describeTable(table);
      if (!columns.sort_order) continue;
      await queryInterface.removeIndex(table, `${table}_sort_order`).catch(() => {});
      await queryInterface.removeColumn(table, 'sort_order');
    }
  },
};
