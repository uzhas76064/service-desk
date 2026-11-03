import Fastify from 'fastify';
import cors from '@fastify/cors';
import { ZodError } from 'zod';
import { MemoryNaryadRepo, MemoryExecutorRepo, MemoryWorkTypeRepo, MemoryTemplateRepo, MemoryUserRepo } from './repos/memory/index.js';
import { NaryadService } from './services/naryad.service.js';
import { naryadRoutes } from './routes/naryads.js';
import { executorRoutes } from './routes/executors.js';
import { workTypeRoutes } from './routes/work-types.js';
import { templateRoutes } from './routes/templates.js';

export async function buildApp() {
  const app = Fastify({ logger: false });

  await app.register(cors, { origin: true });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ZodError) {
      const messages = error.errors.map((e) => e.message).join('; ');
      return reply.status(400).send({ error: messages });
    }
    console.error(error);
    reply.status(500).send({ error: 'Внутренняя ошибка сервера' });
  });

  const naryadRepo = new MemoryNaryadRepo();
  const executorRepo = new MemoryExecutorRepo();
  const workTypeRepo = new MemoryWorkTypeRepo();
  const templateRepo = new MemoryTemplateRepo();
  const _userRepo = new MemoryUserRepo();

  const naryadService = new NaryadService(naryadRepo);

  naryadRoutes(app, naryadService);
  executorRoutes(app, executorRepo);
  workTypeRoutes(app, workTypeRepo);
  templateRoutes(app, templateRepo);

  app.get('/api/health', async () => ({ status: 'ok' }));

  return app;
}
