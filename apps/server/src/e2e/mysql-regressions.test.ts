import { expect, it, vi } from 'vitest';
import { randomInt } from 'node:crypto';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';
import { getPool, closePool } from '../db.js';
import { deliverReminders } from '../bot/mysql-outbox.js';
import { requireCurrentSchema } from '../schema-state.js';
import type { RowDataPacket } from 'mysql2/promise';

it.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('MySQL query сохраняет апостроф и обратный слеш при NO_BACKSLASH_ESCAPES', async () => {
  if (process.env.DB_NAME !== 'portal_test') throw new Error('Укажите отдельную базу portal_test');
  const connection = await getPool().getConnection();
  let previousMode: string | undefined;
  try {
    const [[mode]] = await connection.query<RowDataPacket[]>('SELECT @@SESSION.sql_mode AS value');
    previousMode = String(mode.value);
    await connection.query("SET SESSION sql_mode='STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES'");
    const input = "Синтетический O'Reilly\\тест";
    let rows: RowDataPacket[];
    try {
      [rows] = await connection.query<RowDataPacket[]>('SELECT ? AS value', [input]);
    } catch (error) {
      throw new Error(`Ошибка совместимости драйвера (${(error as { code?: string }).code ?? 'ERROR'})`);
    }
    expect(rows[0].value).toBe(input);
  } finally {
    try {
      if (previousMode !== undefined) await connection.execute('SET SESSION sql_mode=?', [previousMode]);
    } finally {
      connection.release();
      await closePool();
    }
  }
});

it.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('MySQL сохраняет пакет, журнал, дату и очередь напоминаний', async () => {
  if (process.env.DB_NAME !== 'portal_test') throw new Error('Укажите отдельную базу portal_test');
  const pool = getPool();
  const app = await buildApp({ repo: 'mysql', portalWorker: false });
  const headers = { cookie: 'sd_token=' + signToken({ userId: 1, role: 'admin' }) };
  try {
    await requireCurrentSchema(pool);
    const upload = new FormData();
    upload.append('file', new Blob(['Название;Дата\nСинтетический импорт;01.12.2097\nОшибка;30.02.2097']), 'mysql-test.csv');
    upload.append('mapping', JSON.stringify({ Название: 'title', Дата: 'planned_date' }));
    const request = new Request('http://localhost', { method: 'POST', body: upload });
    const imported = await app.inject({
      method: 'POST', url: '/api/import/run',
      headers: { ...headers, 'content-type': request.headers.get('content-type')! },
      payload: Buffer.from(await request.arrayBuffer()),
    });
    expect(imported.statusCode).toBe(200);
    const batch = imported.json();
    expect(batch).toMatchObject({ rows_ok: 1, rows_failed: 1 });
    const restarted = await buildApp({ repo: 'mysql', portalWorker: false });
    try {
      const saved = await restarted.inject({ url: `/api/import/batches/${batch.id}`, headers });
      expect(saved.json()).toMatchObject({ id: batch.id, errors: [{ row: 3, field: 'planned_date' }] });
    } finally {
      await restarted.close();
    }
    const [matching] = await pool.query('SELECT * FROM naryads WHERE import_batch_id = ?', [batch.id]);
    const [order] = matching as { id: number; source: string; planned_date: string; version: number }[];
    expect(order).toMatchObject({ source: 'import', planned_date: '2097-12-01' });
    const executor = await app.appContext.executorRepo.create({ full_name: 'Синтетический исполнитель' });
    const telegramId = randomInt(100_000_000_000, 999_999_999_999);
    await pool.execute("UPDATE executors SET status='active', telegram_id=? WHERE id=?", [telegramId, executor.id]);
    const changed = await app.inject({
      method: 'PUT', url: `/api/naryads/${order.id}`, headers,
      payload: { version: order.version, executor_id: executor.id, work_items: [{ work_type_id: 1, qty: 2 }] },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().events.at(-1).changes.work_items.new).toEqual([{ work_type_id: 1, qty: 2 }]);
    const sender = { sendMessage: vi.fn().mockRejectedValueOnce(new Error('test')).mockResolvedValue(undefined) };
    await deliverReminders(pool, sender, '2097-12-01', '2097-12-01');
    expect(sender.sendMessage).toHaveBeenCalledTimes(1);
    await deliverReminders(pool, sender, '2097-12-01', '2097-12-01');
    expect(sender.sendMessage).toHaveBeenCalledTimes(1);
    await pool.execute('UPDATE notifications_outbox SET send_after=UTC_TIMESTAMP() WHERE naryad_id=?', [order.id]);
    await deliverReminders(pool, sender, '2097-12-01', '2097-12-01');
    await deliverReminders(pool, sender, '2097-12-01', '2097-12-01');
    expect(sender.sendMessage).toHaveBeenCalledTimes(2);
    expect(sender.sendMessage).toHaveBeenLastCalledWith(telegramId, expect.stringContaining('Синтетический импорт'));
  } finally {
    await app.close();
    await closePool();
  }
});
