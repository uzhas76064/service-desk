import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { LocalDesk, DemoDesk } from './portal/adapter.js';
import { PortalWorker } from './portal/worker.js';
import { portalRoutes } from './portal/routes.js';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import { MemoryNaryadRepo, MemoryExecutorRepo, MemoryWorkTypeRepo, MemoryTemplateRepo, MemoryUserRepo, MemoryImportBatchRepo } from './repos/memory/index.js';
import { MysqlNaryadRepo, MysqlExecutorRepo, MysqlWorkTypeRepo, MysqlTemplateRepo, MysqlUserRepo } from './repos/mysql/index.js';
import { NaryadService } from './services/naryad.service.js';
import { naryadRoutes } from './routes/naryads.js';
import { organizationRoutes } from './routes/organizations.js';
import { MemoryOrganizationRepo, MysqlOrganizationRepo } from './repos/organization.repo.js';
import { MemoryKktRepo, MysqlKktRepo } from './repos/kkt.repo.js';
import { kktRoutes } from './routes/kkts.js';
import { executorRoutes } from './routes/executors.js';
import { workTypeRoutes } from './routes/work-types.js';
import { templateRoutes } from './routes/templates.js';
import { authRoutes } from './routes/auth.js';
import { importRoutes } from './routes/import.js';
import { pushRoutes } from './push/routes.js';
import { inboxRoutes } from './push/inbox.js';
import { ImportService } from './services/import.service.js';
import { MysqlImportBatchRepo } from './repos/mysql/import-batch.repo.js';
import { getPool } from './db.js';
import { requireAuth, requireProductionSecret } from './auth.js';
import { NaryadInputError, NaryadNotFoundError, VersionConflictError, InvalidTransitionError } from './repos/errors.js';
import type { IUserRepo, IExecutorRepo, INaryadRepo, IWorkTypeRepo } from './repos/interfaces.js';

export interface AppContext {
  userRepo: IUserRepo;
  executorRepo: IExecutorRepo;
  naryadRepo: INaryadRepo;
  workTypeRepo: IWorkTypeRepo;
}

declare module 'fastify' {
  interface FastifyInstance {
    appContext: AppContext;
  }
}

export async function buildApp(opts?: { repo?: 'memory' | 'mysql'; portalWorker?: boolean; serveWeb?: boolean; pushWorker?: boolean }) {
  requireProductionSecret();
  const repoMode = opts?.repo ?? (process.env.REPO === 'memory' ? 'memory' : process.env.DB_HOST ? 'mysql' : 'memory');
  const app = Fastify({ logger: false });

  await app.register(cors, { origin: process.env.PORTAL_ORIGIN || false, credentials: true });
  await app.register(cookie);

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message).join('; ');
      return reply.status(400).send({ error: messages });
    }
    if (error instanceof NaryadInputError) return reply.status(400).send({ error: error.message });
    if (error instanceof NaryadNotFoundError) return reply.status(404).send({ error: error.message });
    if (error instanceof VersionConflictError) return reply.status(409).send({ error: error.message });
    if (error instanceof InvalidTransitionError) return reply.status(422).send({ error: error.message });
    if ((error as { code?: string })?.code === 'ER_NO_REFERENCED_ROW_2') {
      return reply.status(422).send({ error: 'Одна из связанных записей отсутствует. Обновите страницу.' });
    }
    const status = (error as { statusCode?: number })?.statusCode;
    if (status && status >= 400 && status < 500) {
      const messages: Record<number, string> = { 400: 'Некорректный запрос', 401: 'Не авторизован',
        403: 'Доступ запрещён', 404: 'Не найдено', 413: 'Файл превышает допустимый размер',
        415: 'Неподдерживаемый формат запроса' };
      return reply.status(status).send({ error: messages[status] ?? 'Запрос отклонён' });
    }
    console.error('Ошибка обработки запроса', _req.method, _req.routeOptions.url,
      (error as { code?: string })?.code ?? 'INTERNAL_ERROR');
    reply.status(500).send({ error: 'Внутренняя ошибка сервера' });
  });

  let naryadRepo, executorRepo, workTypeRepo, templateRepo, userRepo: IUserRepo, importBatchRepo;

  if (repoMode === 'mysql') {
    const pool = getPool();
    naryadRepo = new MysqlNaryadRepo(pool);
    executorRepo = new MysqlExecutorRepo(pool);
    workTypeRepo = new MysqlWorkTypeRepo(pool);
    templateRepo = new MysqlTemplateRepo(pool);
    userRepo = new MysqlUserRepo(pool);
    importBatchRepo = new MysqlImportBatchRepo(pool);
  } else {
    naryadRepo = new MemoryNaryadRepo();
    executorRepo = new MemoryExecutorRepo();
    workTypeRepo = new MemoryWorkTypeRepo();
    templateRepo = new MemoryTemplateRepo();
    userRepo = new MemoryUserRepo();
    importBatchRepo = new MemoryImportBatchRepo();
  }

  const organizationRepo = repoMode === 'mysql' ? new MysqlOrganizationRepo(getPool()) : new MemoryOrganizationRepo();
  const kktRepo = repoMode === 'mysql' ? new MysqlKktRepo(getPool()) : new MemoryKktRepo();
  const naryadService = new NaryadService(naryadRepo, organizationRepo, kktRepo);
  const importService = new ImportService(importBatchRepo, naryadRepo);

  const PUBLIC_PATHS = new Set(['/api/auth/login', '/api/auth/logout', '/api/health']);
  app.addHook('preHandler', async (req, reply) => {
    const path = req.url.split('?')[0];
    if (req.routeOptions.config.portal || PUBLIC_PATHS.has(path) || !path.startsWith('/api/')) return;
    return requireAuth(req, reply, userRepo);
  });

  authRoutes(app, userRepo);
  naryadRoutes(app, naryadService, userRepo);
  organizationRoutes(app, organizationRepo);
  kktRoutes(app, kktRepo);
  executorRoutes(app, executorRepo, userRepo);
  workTypeRoutes(app, workTypeRepo);
  templateRoutes(app, templateRepo);
  importRoutes(app, importService, importBatchRepo);
  pushRoutes(app, repoMode === 'mysql' ? getPool() : undefined, opts?.pushWorker);
  inboxRoutes(app, repoMode === 'mysql' ? getPool() : undefined);

  if (process.env.PORTAL_ADAPTER) {
    const mode = process.env.PORTAL_ADAPTER;
    if (repoMode !== 'mysql' || !['local', 'demo'].includes(mode)) {
      throw new Error('Для кабинета настройте MySQL и PORTAL_ADAPTER=local или demo');
    }
    if (process.env.NODE_ENV === 'production' && (
      !process.env.PORTAL_ORIGIN?.startsWith('https://') ||
      (process.env.JWT_SECRET?.length ?? 0) < 32
    )) {
      throw new Error('Для кабинета требуются HTTPS и JWT_SECRET длиной от 32 символов');
    }
    const pool = getPool();
    const local = new LocalDesk(pool, naryadService);
    const desk = mode === 'demo' ? new DemoDesk(local, () => process.env.PORTAL_DEMO_FAULT) : local;
    portalRoutes(app, pool, new PortalWorker(pool, desk), opts?.portalWorker);
  }

  if (opts?.serveWeb || process.env.NODE_ENV === 'production') {
    const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
    app.register(import('@fastify/static'), { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Не найдено' });
      return reply.sendFile('index.html');
    });
  }

  app.get('/api/health', async () => ({ status: 'ok', repo: repoMode }));

  app.appContext = { userRepo, executorRepo, naryadRepo, workTypeRepo };

  return app;
}
