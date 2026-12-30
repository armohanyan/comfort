import { z } from 'zod';
import type { ModelStatic, Model, Order } from 'sequelize';
import { sequelize } from '../database/sequelize';
import { AppError } from '../errors/AppError';

export const reorderDto = z.object({
  ids: z.array(z.string().min(1)).min(1).max(5000),
});

type Sortable = Model & { id: string; sortOrder: number };

/** Position for a new row: after everything that exists. */
export async function nextSortOrder(model: ModelStatic<Model>): Promise<number> {
  const max = (await model.max('sortOrder')) as number | null;
  return Number.isFinite(Number(max)) && max !== null ? Number(max) + 1 : 0;
}

/**
 * Put `ids` in the given order. They may be just part of the table (the siblings of one
 * category, the products of one category): they keep the place in the full list where the
 * first of them was, everything else keeps its relative order, and the whole table is
 * renumbered 0..n so positions stay unique. Only rows whose number changes are written.
 */
export async function applyReorder(
  model: ModelStatic<Model>,
  ids: string[],
  currentOrder: Order,
): Promise<void> {
  const wanted = [...new Set(ids)];
  await sequelize.transaction(async (transaction) => {
    const rows = (await model.findAll({
      attributes: ['id', 'sortOrder'],
      order: currentOrder,
      transaction,
      lock: transaction.LOCK.UPDATE,
    })) as Sortable[];

    const known = new Set(rows.map((row) => row.id));
    const missing = wanted.filter((id) => !known.has(id));
    if (missing.length > 0) throw AppError.notFound(`Unknown id: ${missing[0]}`);

    const moving = new Set(wanted);
    const firstIndex = rows.findIndex((row) => moving.has(row.id));
    const rest = rows.filter((row) => !moving.has(row.id)).map((row) => row.id);
    const insertAt = rows.slice(0, firstIndex).filter((row) => !moving.has(row.id)).length;
    const finalOrder = [...rest.slice(0, insertAt), ...wanted, ...rest.slice(insertAt)];

    const current = new Map(rows.map((row) => [row.id, Number(row.sortOrder)]));
    for (const [index, id] of finalOrder.entries()) {
      if (current.get(id) === index) continue;
      await model.update({ sortOrder: index }, { where: { id }, transaction, silent: true });
    }
  });
}
