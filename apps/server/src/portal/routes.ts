import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'mysql2/promise';
import { z, ZodError } from 'zod';
import {
  draftSchema,
  emptyDraft,
  requestTypes,
  submissionSchema,
  type Draft,
  type Profile,
} from '@service-desk/shared';
import { account, guardOrigin, portalAuth } from './auth.js';
import { changeHint } from './webhook.js';
import { conversation } from './conversation.js';
import {
  detail,
  entry,
  PortalError,
  requestRow,
  rows,
  summary,
  terminal,
  transaction,
  write,
  type Db,
  type RequestRow,
} from './store.js';
import type { PortalWorker } from './worker.js';

function key(req: FastifyRequest) {
  return {
    id: z
      .string()
      .uuid()
      .parse((req.params as { id: string }).id),
    owner: req.portalOwner!,
  };
}
function staffKey(req: FastifyRequest) {
  return {
    ticket: z.coerce
      .number()
      .int()
      .positive()
      .parse((req.params as { id: string }).id),
  };
}
function checkEquipment(profile: Profile, draft: Draft) {
  if (draft.equipment && !profile.equipment.some((k) => k.id === draft.equipment))
    throw new PortalError(400, 'Выберите кассу из своего профиля');
}
async function enqueue(db: Db, r: RequestRow) {
  const hours = r.draft.priority === 'urgent' ? 4 : 24;
  await write(
    db,
    `UPDATE portal_requests SET status='pending',deadline=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? HOUR),updated=UTC_TIMESTAMP(3),version=version+1 WHERE id=?`,
    [hours, r.id],
  );
  await write(
    db,
    "INSERT INTO portal_jobs(request_id,action,due) VALUES(?,'register',UTC_TIMESTAMP(3))",
    [r.id],
  );
  await entry(db, r.id, 'status', 'Заявка отправлена и ожидает регистрации', false);
}
function errors(app: FastifyInstance) {
  app.setErrorHandler((err, req, reply) => {
    const status =
      err instanceof ZodError ? 400 : ((err as { statusCode?: number }).statusCode ?? 500);
    if (status >= 500) req.log.error({ code: (err as { code?: string }).code }, 'portal_error');
    return reply
      .status(status)
      .send({
        error:
          err instanceof PortalError
            ? err.message
            : status === 413
              ? 'Файл слишком большой'
              : status === 400
                ? 'Проверьте поля формы'
                : status === 401
                  ? 'Требуется вход'
                  : 'Не удалось выполнить операцию',
      });
  });
}
export function portalRoutes(
  root: FastifyInstance,
  pool: Pool,
  worker: PortalWorker,
  background = true,
) {
  root.register(
    async (app) => {
      errors(app);
      app.addHook('onRoute', (route) => {
        route.config = { ...route.config, portal: true };
      });
      portalAuth(app, pool);
      app.get('/profile', (req) => account(pool, req.portalOwner!));
      app.get('/types', async () => requestTypes);
      app.get('/requests', async (req) =>
        (
          await rows<RequestRow>(
            pool,
            `SELECT r.*,EXISTS(SELECT 1 FROM portal_entries e WHERE e.request_id=r.id AND unread=1) AS unread
      FROM portal_requests r WHERE owner=? ORDER BY updated DESC,r.id`,
            [req.portalOwner],
          )
        ).map(summary),
      );
      app.get('/notifications', async (req) =>
        rows<{ id: number; requestId: string; text: string; created: Date }>(
          pool,
          `SELECT e.id,r.id AS requestId,e.body AS text,e.created
      FROM portal_entries e JOIN portal_requests r ON r.id=e.request_id WHERE r.owner=? AND e.unread=1 ORDER BY e.id DESC`,
          [req.portalOwner],
        ),
      );
      app.post('/requests/:id/read', async (req) => {
        const r = await requestRow(pool, key(req));
        const { through } = z.object({ through: z.number().int().nonnegative() }).parse(req.body);
        await write(pool, 'UPDATE portal_entries SET unread=0 WHERE request_id=? AND id<=?', [
          r.id,
          through,
        ]);
        return { ok: true };
      });
      app.get('/requests/:id', (req) =>
        transaction(pool, async (db) => detail(db, await requestRow(db, key(req)))),
      );
      app.post('/requests', async (req, reply) => {
        const { id, draft, callback } = z
          .object({
            id: z.string().uuid(),
            draft: draftSchema,
            callback: z.boolean().default(false),
          })
          .strict()
          .parse(req.body);
        const profile = await account(pool, req.portalOwner!);
        checkEquipment(profile, draft);
        const saved = callback
          ? { ...emptyDraft, problem: 'Прошу связаться со мной по телефону из профиля' }
          : draft;
        const result = await transaction(pool, async (db) => {
          // Caller-generated key survives a lost HTTP response and belongs to exactly one account.
          await write(
            db,
            `INSERT INTO portal_requests(id,owner,draft,profile,callback,created,updated)
          VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE id=portal_requests.id`,
            [id, req.portalOwner, JSON.stringify(saved), JSON.stringify(profile), callback],
          );
          const r = await requestRow(db, { id, owner: req.portalOwner! }, true);
          if (callback && r.callback && r.status === 'draft') await enqueue(db, r);
          return { id: r.id, version: r.version };
        });
        return reply.code(201).send(result);
      });
      app.put('/requests/:id', async (req) => {
        const { version, draft } = z
          .object({ version: z.number().int().positive(), draft: draftSchema })
          .strict()
          .parse(req.body);
        return transaction(pool, async (db) => {
          const r = await requestRow(db, key(req), true);
          if (r.status !== 'draft' || r.version !== version)
            throw new PortalError(409, 'Черновик изменился. Откройте его заново');
          checkEquipment(r.profile, draft);
          await write(
            db,
            'UPDATE portal_requests SET draft=?,updated=UTC_TIMESTAMP(3),version=version+1 WHERE id=?',
            [JSON.stringify(draft), r.id],
          );
          return { id: r.id, version: version + 1 };
        });
      });
      app.post('/requests/:id/submit', async (req) =>
        transaction(pool, async (db) => {
          const r = await requestRow(db, key(req), true);
          if (r.status === 'draft') {
            const { version } = z.object({ version: z.number().int().positive() }).parse(req.body);
            if (version !== r.version)
              throw new PortalError(409, 'Проверьте новую версию черновика');
            submissionSchema.parse(r.draft);
            checkEquipment(r.profile, r.draft);
            await enqueue(db, r);
          }
          return { ok: true };
        }),
      );
      app.post('/requests/:id/cancel', async (req) =>
        transaction(pool, async (db) => {
          const r = await requestRow(db, key(req), true);
          if (!r.ticket || terminal(r.status)) throw new PortalError(409, 'Отмена недоступна');
          await write(
            db,
            "UPDATE portal_jobs SET action='cancel',due=UTC_TIMESTAMP(3),attempts=0,failure=NULL WHERE request_id=?",
            [r.id],
          );
          return { ok: true };
        }),
      );
      conversation(app, pool, '/requests', key, false);
    },
    { prefix: '/api/portal' },
  );
  root.register(
    async (app) => {
      errors(app);
      app.addHook('onRequest', async (req, reply) => {
        guardOrigin(req);
        reply.header('Cache-Control', 'private, no-store');
      });
      app.get('/:id', async (req) =>
        transaction(pool, async (db) => detail(db, await requestRow(db, staffKey(req)))),
      );
      conversation(app, pool, '', staffKey, true);
    },
    { prefix: '/api/portal-correspondence' },
  );
  if (process.env.PORTAL_WEBHOOK_SECRET) changeHint(root, pool, process.env.PORTAL_WEBHOOK_SECRET);
  if (background) {
    let active: Promise<void> | undefined;
    const timer = setInterval(() => {
      if (active) return;
      active = (async () => {
        for (let i = 0; i < 20 && (await worker.step()); i++) {
          /* bounded batch */
        }
      })()
        .catch(() => console.warn('portal_worker_unavailable'))
        .finally(() => {
          active = undefined;
        });
    }, 1000);
    timer.unref();
    root.addHook('onClose', async () => {
      clearInterval(timer);
      await active;
    });
  }
}
