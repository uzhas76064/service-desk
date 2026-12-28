import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { createNaryadSchema } from '@service-desk/shared';
import { closePool, getPool } from '../db.js';
import { MysqlNaryadRepo } from '../repos/mysql/naryad.repo.js';
import { VersionConflictError } from '../repos/errors.js';

describe.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('Состав работ на отдельной MySQL', () => {
  const pool = getPool();
  const repo = new MysqlNaryadRepo(pool);
  const actor = { type: 'user' as const, id: 1 };
  let coefficients: Map<number, number>;

  beforeAll(async () => {
    if (process.env.DB_NAME !== 'portal_test') throw new Error('Укажите отдельную базу portal_test');
    const [rows] = await pool.query<RowDataPacket[]>('SELECT id, coefficient FROM work_types WHERE id IN (1,2)');
    coefficients = new Map(rows.map((r) => [r.id, Number(r.coefficient)]));
  });
  afterAll(closePool);

  it('сохраняет порядок, повторяющиеся виды работ, количество и снимки коэффициентов', async () => {
    const items = [{ work_type_id: 2, qty: 3 }, { work_type_id: 1, qty: 1 }, { work_type_id: 2, qty: 5 }];
    const created = await repo.create(createNaryadSchema.parse({ title: 'Синтетический состав', work_items: items }), actor);
    const saved = (await repo.getById(created.id))!;
    expect(saved.work_items.map(({ work_type_id, qty, coefficient }) => ({ work_type_id, qty, coefficient: Number(coefficient) })))
      .toEqual(items.map((item) => ({ ...item, coefficient: coefficients.get(item.work_type_id) })));
    expect(saved.events).toHaveLength(1);
    expect(saved.events[0]).toMatchObject({ event_type: 'created', actor_type: 'user', actor_id: 1 });
    const updated = await repo.update(saved.id, { version: saved.version, work_items: [...items].reverse() }, actor);
    expect(updated.version).toBe(saved.version + 1);
    expect(updated.events.at(-1)?.changes?.work_items).toEqual({ old: items, new: [...items].reverse() });
    await expect(repo.update(saved.id, { version: saved.version, work_items: [] }, actor))
      .rejects.toBeInstanceOf(VersionConflictError);
    expect((await repo.getById(saved.id))?.work_items).toEqual(updated.work_items);
  });

  it('откатывает создание целиком при неизвестном виде работ', async () => {
    const title = 'Синтетический откат ' + randomUUID();
    await expect(repo.create(createNaryadSchema.parse({ title, work_items: [
      { work_type_id: 1, qty: 1 }, { work_type_id: 65535, qty: 1 },
    ] }), actor)).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
    const [rows] = await pool.query<RowDataPacket[]>('SELECT id FROM naryads WHERE title=?', [title]);
    expect(rows).toEqual([]);
  });

  it('восстанавливает прежний состав, версию и журнал после неудачного изменения', async () => {
    const created = await repo.create(createNaryadSchema.parse({
      title: 'Синтетический откат изменения', work_items: [{ work_type_id: 2, qty: 4 }],
    }), actor);
    await expect(repo.update(created.id, { version: created.version, work_items: [
      { work_type_id: 1, qty: 1 }, { work_type_id: 65535, qty: 1 },
    ] }, actor)).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
    const saved = (await repo.getById(created.id))!;
    expect(saved.version).toBe(created.version);
    expect(saved.events).toEqual(created.events);
    expect(saved.work_items).toEqual(created.work_items);
  });
});
