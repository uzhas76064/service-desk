import type { FastifyInstance } from 'fastify';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { getSession } from '../auth.js';

export async function enqueueInbox(db: PoolConnection, orderId: number, broadcast: boolean) {
  await db.execute(
    `INSERT INTO order_notifications (user_id, naryad_id, kind)
     SELECT u.id, n.id, CASE WHEN u.executor_id = n.executor_id THEN 'assigned' ELSE 'new' END
     FROM naryads n JOIN users u ON u.active = 1 AND u.executor_id IS NOT NULL
     WHERE n.id = ? AND (? OR u.executor_id = n.executor_id)`,
    [orderId, broadcast],
  );
}

export function inboxRoutes(app: FastifyInstance, pool?: Pool) {
  app.get('/api/order-notifications', async (req, reply) => {
    const user = getSession(req);
    if (user.executorId == null) return reply.code(403).send({ error: 'Доступно исполнителям' });
    reply.header('Cache-Control', 'no-store');
    if (!pool) return { items: [], unread: 0 };
    const [items] = await pool.execute<RowDataPacket[]>(
      `SELECT id, naryad_id, kind, read_at IS NOT NULL AS is_read
       FROM order_notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30`, [user.userId],
    );
    const [[count]] = await pool.execute<RowDataPacket[]>(
      'SELECT COUNT(*) AS unread FROM order_notifications WHERE user_id = ? AND read_at IS NULL', [user.userId],
    );
    return { items, unread: Number(count.unread) };
  });

  app.post('/api/order-notifications/read', async (req, reply) => {
    const user = getSession(req);
    if (user.executorId == null) return reply.code(403).send({ error: 'Доступно исполнителям' });
    const { through } = z.object({ through: z.number().int().positive().max(0xffffffff) }).parse(req.body);
    await pool?.execute(
      'UPDATE order_notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL AND id <= ?',
      [user.userId, through],
    );
    return { ok: true };
  });
}
