import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNaryadSchema, emptyDraft } from '@service-desk/shared';
import { getPool, closePool } from '../db.js';
import { LocalDesk, type DeskAdapter } from '../portal/adapter.js';
import { PortalWorker, applySnapshot } from '../portal/worker.js';
import { requestRow, detail } from '../portal/store.js';
import { MysqlNaryadRepo } from '../repos/mysql/naryad.repo.js';
import { NaryadService } from '../services/naryad.service.js';
import { deliverWebPush } from '../push/queue.js';
import type { pushCredentials } from '../push/protocol.js';

describe.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('Фоновые операции на отдельной MySQL', () => {
  const pool = getPool();
  const repo = new MysqlNaryadRepo(pool);
  const desk = new LocalDesk(pool, new NaryadService(repo));
  const actor = { type: 'user' as const, id: 1 };
  const requests: string[] = [];
  let owner: number;
  const profile = { organization: 'Синтетический клиент', inn: '0000000000', contact: 'Тест',
    phone: '+70000000000', address: '', equipment: [] };

  beforeAll(async () => {
    if (process.env.DB_NAME !== 'portal_test') throw new Error('Нужна отдельная portal_test');
    const [result] = await pool.execute<import('mysql2/promise').ResultSetHeader>(
      'INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)',
      ['background-' + randomUUID(), 'unused-synthetic-hash', JSON.stringify(profile)],
    );
    owner = result.insertId;
  });
  afterAll(async () => {
    for (const id of requests) {
      await pool.execute('DELETE FROM portal_jobs WHERE request_id=?', [id]);
      await pool.execute('DELETE FROM portal_entries WHERE request_id=?', [id]);
      await pool.execute('DELETE FROM portal_files WHERE request_id=?', [id]);
      await pool.execute('DELETE FROM portal_requests WHERE id=?', [id]);
    }
    if (owner) await pool.execute('DELETE FROM portal_accounts WHERE id=?', [owner]);
    await closePool();
  });

  async function request(ticket: number | null = null) {
    const id = randomUUID();
    requests.push(id);
    await pool.execute(`INSERT INTO portal_requests(id,owner,draft,profile,status,ticket,created,updated)
      VALUES(?,?,?,?,'registered',?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [id, owner, JSON.stringify(emptyDraft), JSON.stringify(profile), ticket]);
    return id;
  }

  it('обрабатывает доступное задание, пока другое заблокировано, и повторяет его после освобождения', async () => {
    const first = await request(), second = await request();
    for (const id of [first, second]) await pool.execute(
      "INSERT INTO portal_jobs(request_id,action,due) VALUES(?,'register','2000-01-01')", [id]);
    const register = vi.fn(async (r: { id: string }) => ({ id: r.id === first ? 2_000_001 : 2_000_002, number: 'Синтетический' }));
    const adapter: DeskAdapter = { register, snapshot: vi.fn(), cancel: vi.fn() };
    const worker = new PortalWorker(pool, adapter);
    const lock = await pool.getConnection();
    try {
      await lock.beginTransaction();
      await lock.query('SELECT id FROM portal_requests WHERE id=? FOR UPDATE', [first]);
      expect(await worker.runBatch(2)).toBe(1);
      expect(register).toHaveBeenCalledTimes(1);
      expect(register.mock.calls[0][0].id).toBe(second);
      await lock.rollback();
      expect(await worker.step()).toBe(true);
      expect(register).toHaveBeenCalledTimes(2);
      expect((await requestRow(pool, { id: first, owner })).ticket).toBe(2_000_001);
      const [[job]] = await pool.query<RowDataPacket[]>('SELECT action,attempts,due>UTC_TIMESTAMP(3) AS scheduled FROM portal_jobs WHERE request_id=?', [first]);
      expect(job).toMatchObject({ action: 'poll', attempts: 0, scheduled: 1 });
    } finally {
      await lock.rollback();
      lock.release();
    }
  });

  it('продвигает курсор через обычные правки и сохраняет последующие смены статуса', async () => {
    const created = await repo.create(createNaryadSchema.parse({ title: 'Синтетический курсор' }), actor);
    const updated = await repo.update(created.id, { version: created.version, title: 'Изменено' }, actor);
    const id = await request(created.id);
    const snapshot = await desk.snapshot(created.id, created.events.at(-1)!.id);
    expect(snapshot.events).toEqual([]);
    expect(snapshot.cursor).toBe(updated.events.at(-1)!.id);
    await applySnapshot(pool, await requestRow(pool, { id, owner }), snapshot);
    expect((await requestRow(pool, { id, owner })).cursor_id).toBe(snapshot.cursor);
    const cancelled = await repo.changeStatus(created.id, 'cancelled', updated.version,
      { cancel_reason: 'Синтетическая отмена' }, actor);
    const next = await desk.snapshot(created.id, snapshot.cursor!);
    expect(next.events).toMatchObject([{ status: 'cancelled' }]);
    await applySnapshot(pool, await requestRow(pool, { id, owner }), next);
    const saved = await requestRow(pool, { id, owner });
    expect(saved).toMatchObject({ status: 'cancelled', cursor_id: cancelled.events.at(-1)!.id });
    expect((await detail(pool, saved)).result).toBe('Синтетическая отмена');
  });

  it('читает актуальное имя исполнителя при неизменной версии наряда', async () => {
    const [executor] = await pool.execute<import('mysql2/promise').ResultSetHeader>(
      'INSERT INTO executors(full_name) VALUES(?)', ['Синтетический исполнитель']);
    const created = await repo.create(createNaryadSchema.parse({ title: 'Имя', executor_id: executor.insertId }), actor);
    const first = await desk.snapshot(created.id, 0);
    await pool.execute('UPDATE executors SET full_name=? WHERE id=?', ['Новое имя', executor.insertId]);
    const next = await desk.snapshot(created.id, first.cursor!);
    expect(next.version).toBe(first.version);
    expect(next.engineer).toBe('Новое имя');
    expect(next.events).toEqual([]);
  });

  it('возвращает прежний формат файлов и вычисляет размер при записи и замене содержимого', async () => {
    const id = await request();
    const content = Buffer.from('%PDF-1.4 Синтетический документ');
    const [file] = await pool.execute<import('mysql2/promise').ResultSetHeader>(
      'INSERT INTO portal_files(request_id,name,mime,content) VALUES(?,?,?,?)', [id, 'synthetic.pdf', 'application/pdf', content]);
    expect((await detail(pool, await requestRow(pool, { id, owner }))).files)
      .toEqual([{ id: file.insertId, name: 'synthetic.pdf', size: content.length }]);
    await pool.execute('UPDATE portal_files SET content=? WHERE id=?', [Buffer.from('new synthetic content'), file.insertId]);
    const [[saved]] = await pool.query<RowDataPacket[]>('SELECT byte_size,OCTET_LENGTH(content) AS actual FROM portal_files WHERE id=?', [file.insertId]);
    expect(saved.byte_size).toBe(saved.actual);
  });

  it('очищает истёкшие push-задания с будущим сроком отправки, сохраняя действующие отложенные', async () => {
    const endpoint = 'https://example.invalid/synthetic-' + randomUUID();
    const [subscription] = await pool.execute<import('mysql2/promise').ResultSetHeader>(
      'INSERT INTO web_push_subscriptions(user_id,endpoint_hash,endpoint,p256dh,auth_secret) VALUES(1,UNHEX(SHA2(?,256)),?,?,?)',
      [endpoint, endpoint, 'unused-synthetic-public-value', 'unused-synthetic-value']);
    try {
      await pool.execute(`INSERT INTO web_push_jobs(subscription_id,recipient_id,naryad_id,kind,due_at,expires_at)
        VALUES(?,1,1,'new',UTC_TIMESTAMP()+INTERVAL 1 DAY,UTC_TIMESTAMP()-INTERVAL 1 SECOND),
              (?,1,1,'new',UTC_TIMESTAMP()+INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 2 DAY)`,
      [subscription.insertId, subscription.insertId]);
      const send = vi.fn().mockResolvedValue(201);
      await deliverWebPush(pool, {} as ReturnType<typeof pushCredentials>, send);
      expect(send).not.toHaveBeenCalled();
      const [jobs] = await pool.query<RowDataPacket[]>(
        'SELECT expires_at>UTC_TIMESTAMP() AS alive FROM web_push_jobs WHERE subscription_id=?', [subscription.insertId]);
      expect(jobs).toMatchObject([{ alive: 1 }]);
      expect(jobs).toHaveLength(1);
    } finally {
      await pool.execute('DELETE FROM web_push_subscriptions WHERE id=?', [subscription.insertId]);
    }
  });
});
