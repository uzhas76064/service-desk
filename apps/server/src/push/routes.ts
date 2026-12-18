import type { FastifyInstance } from 'fastify';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { getSession } from '../auth.js';
import { pushCredentials, pushEndpoint, validPublicKey } from './protocol.js';
import { deliverWebPush } from './queue.js';

const endpoint = z.string().max(2048).refine((url) => pushEndpoint(url) !== null, 'Неизвестный сервис уведомлений');
const subscription = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().refine(validPublicKey), auth: z.string().regex(/^[\w-]{22}$/) }),
});

export function pushRoutes(app: FastifyInstance, pool?: Pool, startWorker = true) {
  const secret = process.env.WEB_PUSH_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_SUBJECT;
  const credentials = pool && secret && subject && /^(mailto:|https:\/\/).+/.test(subject)
    ? pushCredentials(secret, subject) : null;
  app.get('/api/push/config', async (req) => ({
    publicKey: getSession(req).executorId ? credentials?.publicKey ?? null : null,
  }));
  if (!pool) return;
  app.post('/api/push/subscription/status', async (req, reply) => {
    const user = getSession(req);
    if (!user.executorId || !credentials) return { subscribed: false };
    const { endpoint: url } = z.object({ endpoint }).parse(req.body);
    reply.header('Cache-Control', 'no-store');
    const [rows] = await pool.query(
      'SELECT 1 FROM web_push_subscriptions WHERE user_id = ? AND endpoint_hash = UNHEX(SHA2(?, 256))',
      [user.userId, url],
    );
    return { subscribed: Array.isArray(rows) && rows.length > 0 };
  });
  app.post('/api/push/subscription', async (req, reply) => {
    const user = getSession(req);
    if (!user.executorId || !credentials) return reply.code(403).send({ error: 'Уведомления недоступны для этой учётной записи' });
    const { endpoint: url, keys } = subscription.parse(req.body);
    await pool.execute(
      `INSERT INTO web_push_subscriptions (user_id, endpoint_hash, endpoint, p256dh, auth_secret)
       VALUES (?, UNHEX(SHA2(?, 256)), ?, ?, ?) AS next
       ON DUPLICATE KEY UPDATE user_id = next.user_id, p256dh = next.p256dh, auth_secret = next.auth_secret`,
      [user.userId, url, url, keys.p256dh, keys.auth],
    );
    return { ok: true };
  });
  app.delete('/api/push/subscription', async (req) => {
    const { endpoint: url } = z.object({ endpoint }).parse(req.body);
    await pool.execute('DELETE FROM web_push_subscriptions WHERE user_id = ? AND endpoint_hash = UNHEX(SHA2(?, 256))',
      [getSession(req).userId, url]);
    return { ok: true };
  });
  if (!credentials || !startWorker) return;
  let active: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = deliverWebPush(pool, credentials)
      .catch(() => console.error('Не удалось обработать очередь Web Push'))
      .finally(() => { active = undefined; });
  }, 5000);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await active;
  });
}
