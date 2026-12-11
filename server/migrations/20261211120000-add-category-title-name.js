'use strict';

/**
 * Singular category name used to build product titles, e.g. "Skirting board"
 * → `Skirting board 80mm 2,2m "Ideal Standart", 341 Alder`.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('categories');
    if (table.title_name) return;
    await queryInterface.addColumn('categories', 'title_name', {
      type: Sequelize.JSON,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('categories');
    if (!table.title_name) return;
    await queryInterface.removeColumn('categories', 'title_name');
  },
};
