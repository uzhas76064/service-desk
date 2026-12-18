import { createECDH, randomBytes } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import type { RowDataPacket } from 'mysql2/promise';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';
import { closePool, getPool } from '../db.js';
import { deliverWebPush } from '../push/queue.js';
import { pushCredentials, sendPush } from '../push/protocol.js';

it.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('сохраняет уведомления без подписки и отправляет push на подписанные устройства', async () => {
  if (process.env.DB_NAME !== 'portal_test') throw new Error('Укажите тестовую базу portal_test');
  const keys = createECDH('prime256v1');
  const publicKey = keys.generateKeys('base64url');
  const privateKey = keys.getPrivateKey('base64url');
  const subject = 'mailto:test@example.com';
  vi.stubEnv('WEB_PUSH_PRIVATE_KEY', privateKey);
  vi.stubEnv('WEB_PUSH_SUBJECT', subject);
  const app = await buildApp({ repo: 'mysql', pushWorker: false, portalWorker: false });
  const pool = getPool();
  const admin = { cookie: 'sd_token=' + signToken({ userId: 1, role: 'admin' }) };
  const subscribed: { executorId: number; login: string; userId: number; endpoint: string; headers: { cookie: string } }[] = [];
  try {
    for (const name of ['Первый', 'Второй']) {
      const executor = await app.appContext.executorRepo.create({ full_name: name });
      const login = 'push-' + randomBytes(8).toString('hex');
      const user = (await app.appContext.userRepo.createExecutorAccount({
        full_name: name, executor_id: executor.id, login, password_hash: 'unused-in-test',
      }))!;
      const headers = { cookie: 'sd_token=' + signToken({ userId: user.id, role: 'manager' }) };
      const endpoint = 'https://fcm.googleapis.com/fcm/send/' + login;
      expect((await app.inject({ url: '/api/push/config', headers })).json().publicKey).toBe(publicKey);
      const subscribe = () => app.inject({ method: 'POST', url: '/api/push/subscription', headers,
        payload: { endpoint, keys: { p256dh: publicKey, auth: randomBytes(16).toString('base64url') } } });
      if (subscribed.length === 0) {
        expect((await subscribe()).statusCode).toBe(200);
        expect((await subscribe()).statusCode).toBe(200);
      }
      subscribed.push({ executorId: executor.id, login, userId: user.id, endpoint, headers });
    }
    const [first, second] = subscribed;
    for (const [recipient, expected] of [[first, true], [second, false]] as const) {
      const status = await app.inject({ method: 'POST', url: '/api/push/subscription/status',
        headers: recipient.headers, payload: { endpoint: first.endpoint } });
      expect(status.json()).toEqual({ subscribed: expected });
    }
    const created = await app.inject({
      method: 'POST', url: '/api/naryads', headers: admin, payload: { title: 'Тест Web Push' },
    });
    expect(created.statusCode).toBe(201);
    const { id, version } = created.json();
    const current = await app.inject({ url: '/api/naryads?scope=current&search=Тест+Web+Push', headers: admin });
    expect(current.json().data).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    const jobs = async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT recipient_id, kind FROM web_push_jobs WHERE naryad_id = ? ORDER BY id', [id],
      );
      return rows.map((row) => [row.recipient_id, row.kind]);
    };
    const inbox = async ({ headers }: typeof first) =>
      (await app.inject({ url: '/api/order-notifications', headers })).json();
    expect(await jobs()).toEqual([[first.userId, 'new']]);
    expect(await inbox(first)).toMatchObject({ unread: 1, items: [{ naryad_id: id, kind: 'new', is_read: 0 }] });
    expect(await inbox(second)).toMatchObject({ unread: 1, items: [{ naryad_id: id, kind: 'new', is_read: 0 }] });
    const { items: [seen] } = await inbox(first);
    const updated = await app.inject({ method: 'PUT', url: `/api/naryads/${id}`, headers: admin,
      payload: { version, executor_id: first.executorId } });
    expect(updated.statusCode).toBe(200);
    const accepted = await app.inject({ method: 'POST', url: `/api/naryads/${id}/status`, headers: first.headers,
      payload: { status: 'accepted', version: updated.json().version } });
    expect(accepted.statusCode).toBe(200);
    expect((await jobs()).slice(1)).toEqual([[first.userId, 'assigned'], [first.userId, 'accepted']]);
    expect(await inbox(first)).toMatchObject({ unread: 2, items: [{ kind: 'assigned' }, { kind: 'new' }] });
    const read = await app.inject({ method: 'POST', url: '/api/order-notifications/read',
      headers: first.headers, payload: { through: seen.id } });
    expect(read.statusCode).toBe(200);
    expect(await inbox(first)).toMatchObject({ unread: 1, items: [{ kind: 'assigned', is_read: 0 }, { kind: 'new', is_read: 1 }] });
    expect(await inbox(second)).toMatchObject({ unread: 1, items: [{ kind: 'new', is_read: 0 }] });
    const delivered = vi.fn(async (..._args: Parameters<typeof sendPush>) => 201);
    const sending: typeof sendPush = async (...args) =>
      JSON.parse(args[4]).orderId === id ? delivered(...args) : 201;
    for (let i = 0; i < 10 && (await jobs()).length; i++) {
      await deliverWebPush(pool, pushCredentials(privateKey, subject), sending);
    }
    expect(delivered).toHaveBeenCalledTimes(3);
    expect(delivered).toHaveBeenCalledWith(expect.anything(), new URL(first.endpoint), expect.any(String),
      expect.any(String), JSON.stringify({ title: 'Вам назначен наряд', orderId: id }));
    expect(await jobs()).toEqual([]);
    const unsubscribed = await app.inject({ method: 'DELETE', url: '/api/push/subscription',
      headers: first.headers, payload: { endpoint: first.endpoint } });
    expect(unsubscribed.statusCode).toBe(200);
  } finally {
    for (const row of subscribed) await pool.execute('DELETE FROM web_push_subscriptions WHERE user_id = ?', [row.userId]);
    await app.close();
    await closePool();
    vi.unstubAllEnvs();
  }
});
