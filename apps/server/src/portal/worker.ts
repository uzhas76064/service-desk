import type { Pool } from 'mysql2/promise';
import { statusLabels, type PortalStatus } from '@service-desk/shared';
import { type DeskAdapter, type DeskSnapshot, PermanentFailure, publicStatus } from './adapter.js';
import { type Db, type RequestRow, entry, rows, terminal, transaction, write } from './store.js';

export async function applySnapshot(db: Db, r: RequestRow, s: DeskSnapshot) {
  if (s.version < r.desk_version) return;
  let cursor = r.cursor_id,
    status = r.status;
  const display = (next: PortalStatus) => (r.waiting && !terminal(next) ? 'question' : next);
  for (const event of [...s.events].sort((a, b) => a.id - b.id)) {
    if (event.id <= cursor) continue;
    cursor = event.id;
    const next = display(publicStatus[event.status]);
    if (next !== status) await entry(db, r.id, 'status', statusLabels[next], true, event.at);
    status = next;
  }
  cursor = Math.max(cursor, s.cursor ?? 0);
  const next = display(publicStatus[s.status]);
  if (next !== status) await entry(db, r.id, 'status', statusLabels[next], true);
  const changed =
    cursor !== r.cursor_id ||
    r.status !== next ||
    r.result !== s.result ||
    r.engineer !== s.engineer;
  await write(
    db,
    `UPDATE portal_requests SET desk_version=?,desk_status=?,engineer=?,status=?,cursor_id=?,result=?,completed=?,waiting=?,
    updated=IF(?,UTC_TIMESTAMP(3),updated),last_synced=UTC_TIMESTAMP(3) WHERE id=?`,
    [
      s.version,
      s.status,
      s.engineer,
      next,
      cursor,
      s.result,
      s.completed,
      terminal(next) ? 0 : r.waiting,
      changed,
      r.id,
    ],
  );
}
async function withTimeout<T>(action: Promise<T>, ms = 10000): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('delivery_timeout')), ms);
  });
  try {
    return await Promise.race([action, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
export class PortalWorker {
  constructor(
    private pool: Pool,
    private desk: DeskAdapter,
  ) {}
  async step(): Promise<boolean> {
    return (await this.runBatch(1)) > 0;
  }

  async runBatch(limit = 20): Promise<number> {
    const pending = await rows<{ request_id: string }>(
      this.pool,
      'SELECT request_id FROM portal_jobs WHERE due <= UTC_TIMESTAMP(3) ORDER BY due, request_id LIMIT ?',
      [limit],
    );
    let processed = 0;
    for (const job of pending) {
      if (await this.process(job.request_id)) processed++;
    }
    return processed;
  }

  private async process(requestId: string): Promise<boolean> {
    return transaction(this.pool, async (db) => {
      const [r] = await rows<RequestRow>(
        db,
        'SELECT * FROM portal_requests WHERE id=? FOR UPDATE SKIP LOCKED',
        [requestId],
      );
      if (!r) return false;
      const [job] = await rows<{
        request_id: string;
        action: 'register' | 'poll' | 'cancel';
        attempts: number;
      }>(
        db,
        `
        SELECT request_id,action,attempts FROM portal_jobs
        WHERE request_id=? AND due<=UTC_TIMESTAMP(3) FOR UPDATE`,
        [r.id],
      );
      if (!job) return false;
      await db.query('SAVEPOINT delivery');
      try {
        if (job.action === 'register') {
          const link = await withTimeout(this.desk.register(r));
          await write(
            db,
            `UPDATE portal_requests SET ticket=?,number=?,status='registered',desk_status='new',updated=UTC_TIMESTAMP(3),last_synced=UTC_TIMESTAMP(3) WHERE id=?`,
            [link.id, link.number, r.id],
          );
          await entry(db, r.id, 'status', 'Заявка зарегистрирована', true);
        } else {
          if (!r.ticket) throw new PermanentFailure('missing_link');
          if (job.action === 'cancel') await withTimeout(this.desk.cancel(r.ticket));
          await applySnapshot(db, r, await withTimeout(this.desk.snapshot(r.ticket, r.cursor_id)));
        }
        await write(
          db,
          "UPDATE portal_jobs SET action='poll',attempts=0,failure=NULL,due=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 15 SECOND) WHERE request_id=?",
          [r.id],
        );
      } catch (error) {
        // Undo partial projections. A committed registration in the desk is recoverable by portal_key.
        await db.query('ROLLBACK TO SAVEPOINT delivery');
        const attempts = job.attempts + 1;
        const permanent = error instanceof PermanentFailure;
        const due =
          permanent || attempts >= 8
            ? null
            : new Date(Date.now() + Math.min(300000, 1000 * 2 ** attempts));
        const code = permanent ? error.message : 'temporarily_unavailable';
        await write(db, 'UPDATE portal_jobs SET attempts=?,due=?,failure=? WHERE request_id=?', [
          attempts,
          due,
          code,
          r.id,
        ]);
        console.warn('portal_delivery', { request: r.id, action: job.action, attempts, code });
      }
      return true;
    });
  }
}
