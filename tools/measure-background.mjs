import mysql from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { PortalWorker } from '../apps/server/dist/portal/worker.js';
import { deliverWebPush } from '../apps/server/dist/push/queue.js';
import { LocalDesk } from '../apps/server/dist/portal/adapter.js';
import { MysqlNaryadRepo } from '../apps/server/dist/repos/mysql/naryad.repo.js';
import { NaryadService } from '../apps/server/dist/services/naryad.service.js';
import { createNaryadSchema } from '../packages/shared/dist/index.js';

if (process.env.DB_NAME !== 'portal_test' || process.env.PERFORMANCE_MYSQL_TEST !== '1') {
  throw new Error('Нужна одноразовая portal_test с PERFORMANCE_MYSQL_TEST=1');
}
const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, connectionLimit: 1,
});
const unexpected = async () => { throw new Error('Ожидалась пустая очередь'); };
const worker = new PortalWorker(pool, { register: unexpected, snapshot: unexpected, cancel: unexpected });
const tick = async () => {
  if (worker.runBatch) return worker.runBatch();
  for (let i = 0; i < 20 && await worker.step(); i++) { /* previous runner */ }
};
async function counters() {
  const [rows] = await pool.query("SHOW SESSION STATUS WHERE Variable_name IN ('Questions','Com_begin','Com_commit','Com_delete','Handler_read_next','Handler_read_rnd_next')");
  return Object.fromEntries(rows.map((r) => [r.Variable_name, Number(r.Value)]));
}
async function measure(name, action) {
  await action();
  const before = await counters(), times = [];
  for (let i = 0; i < 12; i++) {
    const start = performance.now();
    await action();
    times.push(performance.now() - start);
  }
  const after = await counters();
  times.sort((a, b) => a - b);
  console.log(JSON.stringify({ name, iterations: 12, sql_commands_per_iteration: (after.Questions - before.Questions - 1) / 12,
    transactions: after.Com_begin - before.Com_begin, deletes: after.Com_delete - before.Com_delete,
    index_next_reads_per_iteration: (after.Handler_read_next - before.Handler_read_next) / 12,
    scan_reads_per_iteration: (after.Handler_read_rnd_next - before.Handler_read_rnd_next) / 12,
    median_ms: Number(((times[5] + times[6]) / 2).toFixed(3)) }));
}
const requestId = randomUUID();
let owner;
let orderId;
let subscriptionId;
try {
  const [[{ jobs }]] = await pool.query(`SELECT (SELECT COUNT(*) FROM portal_jobs) + (SELECT COUNT(*) FROM web_push_jobs) AS jobs`);
  if (jobs) throw new Error('Для замера пустых очередей используйте свежую одноразовую базу');
  await measure('idle_portal_tick', tick);
  await measure('idle_web_push_tick', () => deliverWebPush(pool, undefined, unexpected));
  const endpoint = `https://example.invalid/synthetic-${requestId}`;
  const [subscription] = await pool.query(
    'INSERT INTO web_push_subscriptions(user_id,endpoint_hash,endpoint,p256dh,auth_secret) VALUES(1,UNHEX(SHA2(?,256)),?,?,?)',
    [endpoint, endpoint, 'unused-synthetic-public-value', 'unused-synthetic-value']);
  subscriptionId = subscription.insertId;
  await pool.query('INSERT INTO web_push_jobs(subscription_id,recipient_id,naryad_id,kind,due_at,expires_at) VALUES ?',
    [Array.from({ length: 2000 }, () => [subscriptionId, 1, 1, 'new', '2099-01-01', '2099-02-01'])]);
  await measure('future_2000_web_push_jobs', () => deliverWebPush(pool, undefined, unexpected));
  await pool.query('DELETE FROM web_push_subscriptions WHERE id=?', [subscriptionId]);
  subscriptionId = undefined;
  const [created] = await pool.query('INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)',
    ['benchmark-' + requestId, 'unused-synthetic-hash', JSON.stringify({ equipment: [] })]);
  owner = created.insertId;
  await pool.query('INSERT INTO portal_requests(id,owner,draft,profile,created,updated) VALUES(?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
    [requestId, owner, '{}', '{"equipment":[]}']);
  const content = Buffer.alloc(2 * 1024 * 1024, 65);
  for (let i = 0; i < 12; i++) await pool.query('INSERT INTO portal_files(request_id,name,mime,content) VALUES(?,?,?,?)',
    [requestId, `synthetic-${i}.pdf`, 'application/pdf', content]);
  const [columns] = await pool.query("SHOW COLUMNS FROM portal_files LIKE 'byte_size'");
  const size = columns.length ? 'byte_size' : 'OCTET_LENGTH(content)';
  await measure('metadata_12_files_2mb', () => pool.query(
    `SELECT id,name,${size} AS size FROM portal_files WHERE request_id=? ORDER BY id`, [requestId]));
  const repo = new MysqlNaryadRepo(pool);
  const createdOrder = await repo.create(createNaryadSchema.parse({ title: 'Синтетическая история' }), { type: 'user', id: 1 });
  orderId = createdOrder.id;
  const events = Array.from({ length: 2000 }, () => [orderId, 'system', 'updated', '{"title":{"old":"A","new":"B"}}']);
  await pool.query('INSERT INTO naryad_events(naryad_id,actor_type,event_type,changes) VALUES ?', [events]);
  const desk = new LocalDesk(pool, new NaryadService(repo));
  let cursor = createdOrder.events.at(-1).id;
  await measure('snapshot_after_2000_non_status_updates', async () => {
    const snapshot = await desk.snapshot(orderId, cursor);
    cursor = snapshot.cursor ?? snapshot.events.at(-1)?.id ?? cursor;
  });
} catch (error) {
  console.error('Не удалось выполнить синтетический замер', error.code ?? 'BENCHMARK_ERROR');
  process.exitCode = 1;
} finally {
  if (subscriptionId) await pool.query('DELETE FROM web_push_subscriptions WHERE id=?', [subscriptionId]);
  if (orderId) await pool.query('DELETE FROM naryads WHERE id=?', [orderId]);
  await pool.query('DELETE FROM portal_files WHERE request_id=?', [requestId]);
  await pool.query('DELETE FROM portal_requests WHERE id=?', [requestId]);
  if (owner) await pool.query('DELETE FROM portal_accounts WHERE id=?', [owner]);
  await pool.end();
}
