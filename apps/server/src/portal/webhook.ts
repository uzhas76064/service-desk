import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'mysql2/promise';
import { z } from 'zod';
import { write } from './store.js';

// A signed hint accelerates the normal pull. Statuses and comments are never trusted from a callback.
export function changeHint(app: FastifyInstance, pool: Pool, secret: string) {
  if (Buffer.byteLength(secret) < 32)
    throw new Error('PORTAL_WEBHOOK_SECRET должен содержать минимум 32 байта');
  app.post(
    '/api/integration/portal/changed',
    { config: { portal: true }, bodyLimit: 1024 },
    async (req, reply) => {
      const data = z
        .object({ ticket: z.number().int().positive(), time: z.number().int().positive() })
        .strict()
        .safeParse(req.body);
      const signature = req.headers['x-portal-signature'];
      if (!data.success || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature))
        return reply.code(401).send();
      const { ticket, time } = data.data;
      const expected = createHmac('sha256', secret)
        .update(time + '.' + ticket)
        .digest();
      if (
        Math.abs(Date.now() / 1000 - time) > 300 ||
        !timingSafeEqual(expected, Buffer.from(signature, 'hex'))
      )
        return reply.code(401).send();
      await write(
        pool,
        `UPDATE portal_jobs j JOIN portal_requests r ON j.request_id=r.id
      SET j.due=LEAST(j.due,UTC_TIMESTAMP(3)) WHERE r.ticket=? AND j.action='poll' AND j.attempts=0`,
        [ticket],
      );
      return reply.code(204).send();
    },
  );
}
