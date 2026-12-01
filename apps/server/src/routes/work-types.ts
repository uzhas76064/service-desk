import type { FastifyInstance } from 'fastify';
import { createWorkTypeSchema, updateWorkTypeSchema } from '@service-desk/shared';
import type { IWorkTypeRepo } from '../repos/interfaces.js';
import { requireAdmin } from '../auth.js';

export function workTypeRoutes(app: FastifyInstance, repo: IWorkTypeRepo) {
  app.get('/api/work-types', async () => repo.list());

  app.get<{ Params: { id: string } }>('/api/work-types/:id', async (req, reply) => {
    const result = await repo.getById(Number(req.params.id));
    if (!result) return reply.status(404).send({ error: 'Вид работ не найден' });
    return result;
  });

  app.post('/api/work-types', { preHandler: requireAdmin }, async (req, reply) => {
    const data = createWorkTypeSchema.parse(req.body);
    return reply.status(201).send(await repo.create(data));
  });

  app.put<{ Params: { id: string } }>('/api/work-types/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const data = updateWorkTypeSchema.parse(req.body);
    const result = await repo.update(Number(req.params.id), data);
    if (!result) return reply.status(404).send({ error: 'Вид работ не найден' });
    return result;
  });
}
