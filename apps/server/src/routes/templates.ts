import type { FastifyInstance } from 'fastify';
import { createTemplateSchema, updateTemplateSchema } from '@service-desk/shared';
import type { ITemplateRepo } from '../repos/interfaces.js';
import type { JwtPayload } from '../auth.js';

export function templateRoutes(app: FastifyInstance, repo: ITemplateRepo) {
  app.get('/api/templates', async () => repo.list());

  app.get<{ Params: { id: string } }>('/api/templates/:id', async (req, reply) => {
    const result = await repo.getById(Number(req.params.id));
    if (!result) return reply.status(404).send({ error: 'Шаблон не найден' });
    return result;
  });

  app.post('/api/templates', async (req, reply) => {
    const data = createTemplateSchema.parse(req.body);
    const user = (req as any).user as JwtPayload;
    return reply.status(201).send(await repo.create(data, user.userId));
  });

  app.put<{ Params: { id: string } }>('/api/templates/:id', async (req, reply) => {
    const data = updateTemplateSchema.parse(req.body);
    const result = await repo.update(Number(req.params.id), data);
    if (!result) return reply.status(404).send({ error: 'Шаблон не найден' });
    return result;
  });

  app.delete<{ Params: { id: string } }>('/api/templates/:id', async (req, reply) => {
    const ok = await repo.remove(Number(req.params.id));
    if (!ok) return reply.status(404).send({ error: 'Шаблон не найден' });
    return { ok: true };
  });
}
