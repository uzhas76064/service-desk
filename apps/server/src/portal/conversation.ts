import { createHash } from 'node:crypto';
import { publicStatus } from './adapter.js';
import { enqueueCustomerReply } from '../push/queue.js';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'mysql2/promise';
import {
  entry,
  PortalError,
  requestRow,
  rows,
  terminal,
  transaction,
  write,
  type RequestRow,
} from './store.js';

type Key = { ticket: number } | { id: string; owner: number };
export function conversation(
  app: FastifyInstance,
  pool: Pool,
  prefix: string,
  key: (req: FastifyRequest) => Key,
  staff: boolean,
) {
  const base = prefix + '/:id';
  app.post(base + '/messages', async (req) => {
    const { text, kind, operation } = z
      .object({
        operation: z.string().uuid().optional(),
        text: z.string().trim().min(1).max(4000),
        kind: z.enum(staff ? ['staff', 'question'] : ['customer']).optional(),
      })
      .strict()
      .parse(req.body);
    return transaction(pool, async (db) => {
      const r = await requestRow(db, key(req), true);
      if (
        operation &&
        (
          await rows(db, 'SELECT id FROM portal_entries WHERE request_id=? AND operation_key=?', [
            r.id,
            operation,
          ])
        ).length
      )
        return { ok: true };
      if (!r.ticket || (terminal(r.status) && !staff))
        throw new PortalError(409, 'Переписка по этой заявке закрыта');
      if (terminal(r.status) && kind === 'question') throw new PortalError(409, 'Заявка завершена');
      const question = staff && kind === 'question';
      await write(
        db,
        'INSERT INTO portal_entries(request_id,kind,body,unread,created,operation_key) VALUES(?,?,?,?,UTC_TIMESTAMP(3),?)',
        [
          r.id,
          question ? 'question' : staff ? 'staff' : 'customer',
          text,
          staff,
          operation ?? null,
        ],
      );
      const waiting = question ? 1 : staff ? r.waiting : 0;
      const status = question
        ? 'question'
        : !staff && r.status === 'question'
          ? publicStatus[r.desk_status ?? 'new']
          : r.status;
      await write(
        db,
        'UPDATE portal_requests SET waiting=?,status=?,updated=UTC_TIMESTAMP(3) WHERE id=?',
        [waiting, status, r.id],
      );
      if (!staff && r.ticket) await enqueueCustomerReply(db, r.ticket);
      return { ok: true };
    });
  });
  app.post(base + '/files', async (req) => {
    const k = key(req);
    await requestRow(pool, k);
    const part = await req.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 } });
    if (!part) throw new PortalError(400, 'Выберите файл');
    const data = await part.toBuffer();
    const name = part.filename.normalize('NFC');
    const ext = name.split('.').at(-1)?.toLowerCase();
    const signatures: Record<string, [string, Buffer]> = {
      pdf: ['application/pdf', Buffer.from('%PDF-')],
      png: ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
      jpg: ['image/jpeg', Buffer.from('ffd8ff', 'hex')],
      jpeg: ['image/jpeg', Buffer.from('ffd8ff', 'hex')],
    };
    const format = signatures[ext ?? ''];
    if (
      !/^[\p{L}\p{N} _().-]{1,160}$/u.test(name) ||
      !Array.isArray(format) ||
      !data.subarray(0, format[1].length).equals(format[1]) ||
      part.mimetype !== format[0]
    )
      throw new PortalError(400, 'Допустимы PDF, PNG и JPEG до 2 МБ');
    return transaction(pool, async (db) => {
      const r = await requestRow(db, k, true);
      const fingerprint = createHash('sha256').update(name).update('\0').update(data).digest('hex');
      const [old] = await rows<{ id: number }>(
        db,
        'SELECT id FROM portal_files WHERE request_id=? AND fingerprint=?',
        [r.id, fingerprint],
      );
      if (old) return { id: old.id, name, size: data.length };
      if (terminal(r.status) || r.status === 'pending')
        throw new PortalError(409, 'Сейчас нельзя добавить документ');
      const [count] = await rows<{ n: number }>(
        db,
        'SELECT COUNT(*) AS n FROM portal_files WHERE request_id=?',
        [r.id],
      );
      if (count.n >= 12) throw new PortalError(409, 'К заявке можно приложить до 12 файлов');
      const result = await write(
        db,
        'INSERT INTO portal_files(request_id,name,mime,content,fingerprint) VALUES(?,?,?,?,?)',
        [r.id, name, format[0], data, fingerprint],
      );
      await entry(
        db,
        r.id,
        'file',
        (staff ? 'Сервисная служба добавила' : 'Клиент добавил') + ' документ «' + name + '»',
        staff,
      );
      await write(db, 'UPDATE portal_requests SET updated=UTC_TIMESTAMP(3) WHERE id=?', [r.id]);
      return { id: result.insertId, name, size: data.length };
    });
  });
  app.get(base + '/files/:file', async (req, reply) => {
    const r: RequestRow = await requestRow(pool, key(req));
    const { file } = req.params as { file: string };
    const [f] = await rows<{ name: string; content: Buffer }>(
      pool,
      'SELECT name,content FROM portal_files WHERE request_id=? AND id=?',
      [r.id, z.coerce.number().int().positive().parse(file)],
    );
    if (!f) throw new PortalError(404, 'Документ не найден');
    return reply
      .type('application/octet-stream')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', 'sandbox')
      .header('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(f.name))
      .send(f.content);
  });
}
