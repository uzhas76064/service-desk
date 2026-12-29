import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { NaryadEvent } from '@service-desk/shared';
import { pushCredentials, pushEndpoint, sendPush } from './protocol.js';
import { enqueueInbox } from './inbox.js';

type Event = Omit<NaryadEvent, 'id' | 'created_at'>;

export async function enqueueOrderPush(db: PoolConnection, event: Event) {
  const broadcast = event.event_type === 'created';
  const previousExecutor = event.changes?.executor_id?.old;
  const removed = typeof previousExecutor === 'number' ? previousExecutor : null;
  const kind = event.event_type === 'created' ? 'new'
    : event.event_type === 'grabbed_from_pool' || event.to_status === 'assigned' || event.changes?.executor_id?.new ? 'assigned'
    : event.to_status === 'new' ? 'unassigned'
    : event.to_status === 'done' ? 'done' : event.to_status === 'cancelled' ? 'cancelled'
    : event.to_status === 'on_hold' ? 'on_hold' : event.to_status === 'accepted' ? 'accepted'
    : event.to_status === 'in_progress' ? 'in_progress'
    : event.event_type === 'updated' ? 'updated' : null;
  if (!kind) return;
  if (kind === 'new' || kind === 'assigned') await enqueueInbox(db, event.naryad_id, broadcast);
  await db.execute(
    `INSERT INTO web_push_jobs (subscription_id, recipient_id, naryad_id, kind, due_at, expires_at)
     SELECT s.id, u.id, n.id,
       CASE WHEN u.executor_id = n.executor_id AND ? = 'new' THEN 'assigned'
            WHEN u.executor_id <> COALESCE(n.executor_id, 0) AND NOT ? THEN 'unassigned'
            ELSE ? END,
       UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 1 HOUR
     FROM naryads n
     JOIN users u ON u.active = 1 AND u.executor_id IS NOT NULL
     JOIN web_push_subscriptions s ON s.user_id = u.id
     WHERE n.id = ? AND (? OR u.executor_id = n.executor_id OR u.executor_id = ?)`,
    [kind, broadcast, kind, event.naryad_id, broadcast, removed],
  );
}

export async function enqueueCustomerReply(db: PoolConnection, orderId: number) {
  await db.execute(
    `INSERT INTO web_push_jobs (subscription_id, recipient_id, naryad_id, kind, due_at, expires_at)
     SELECT s.id, u.id, n.id, 'reply', UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 1 HOUR
     FROM naryads n JOIN users u ON u.executor_id = n.executor_id AND u.active = 1
     JOIN web_push_subscriptions s ON s.user_id = u.id WHERE n.id = ?`, [orderId],
  );
}

const titles: Record<string, string> = {
  new: 'Новый наряд', assigned: 'Вам назначен наряд', unassigned: 'Назначение снято',
  updated: 'Наряд изменён', accepted: 'Наряд принят', in_progress: 'Наряд в работе',
  on_hold: 'Наряд отложен', done: 'Наряд завершён', cancelled: 'Наряд отменён',
  reply: 'Ответ клиента по наряду',
};

export async function deliverWebPush(pool: Pool, credentials: ReturnType<typeof pushCredentials>, send = sendPush) {
  const [[pending]] = await pool.query<RowDataPacket[]>(
    `SELECT EXISTS(SELECT 1 FROM web_push_jobs WHERE due_at <= UTC_TIMESTAMP())
       OR EXISTS(SELECT 1 FROM web_push_jobs WHERE expires_at <= UTC_TIMESTAMP()) AS ready`,
  );
  if (!pending.ready) return;
  const db = await pool.getConnection();
  const lockKey = "CONCAT('desk.webpush.', LEFT(SHA2(DATABASE(), 256), 40))";
  try {
    const [[lock]] = await db.query<RowDataPacket[]>(`SELECT GET_LOCK(${lockKey}, 0) AS acquired`);
    if (lock.acquired !== 1) return;
    try {
      await db.query('DELETE FROM web_push_jobs WHERE expires_at <= UTC_TIMESTAMP()');
      const [jobs] = await db.query<RowDataPacket[]>(
        `SELECT j.*, s.endpoint, s.p256dh, s.auth_secret, u.active, u.executor_id, s.user_id
         FROM web_push_jobs j JOIN web_push_subscriptions s ON s.id = j.subscription_id
         JOIN users u ON u.id = s.user_id WHERE j.due_at <= UTC_TIMESTAMP()
         ORDER BY j.due_at, j.id LIMIT 8`,
      );
      await Promise.all(jobs.map(async (job) => {
        const endpoint = pushEndpoint(job.endpoint);
        const discard = () => db.execute('DELETE FROM web_push_jobs WHERE id = ?', [job.id]);
        if (!job.active || !job.executor_id || job.user_id !== job.recipient_id || !endpoint) return discard();
        const payload = JSON.stringify({ title: titles[job.kind] ?? 'Наряды ККТ', orderId: job.naryad_id });
        const status = await send(credentials, endpoint, job.p256dh, job.auth_secret, payload).catch(() => 0);
        if (status === 404 || status === 410) {
          return db.execute('DELETE FROM web_push_subscriptions WHERE id = ? AND user_id = ?', [job.subscription_id, job.user_id]);
        }
        const attempts = job.attempts + 1;
        if ((status >= 200 && status < 300) || attempts >= 5) return discard();
        return db.execute(`UPDATE web_push_jobs SET attempts = ?,
          due_at = UTC_TIMESTAMP() + INTERVAL ? SECOND WHERE id = ?`, [attempts, 30 * 2 ** attempts, job.id]);
      }));
    } finally {
      await db.query(`DO RELEASE_LOCK(${lockKey})`);
    }
  } finally {
    db.release();
  }
}
