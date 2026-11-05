import type { FastifyInstance } from 'fastify';
import { createExecutorSchema, updateExecutorSchema, setExecutorStatusSchema } from '@service-desk/shared';
import type { IExecutorRepo } from '../repos/interfaces.js';

export function executorRoutes(app: FastifyInstance, repo: IExecutorRepo) {
  app.get('/api/executors', async () => repo.list());

  app.get<{ Params: { id: string } }>('/api/executors/:id', async (req, reply) => {
    const result = await repo.getById(Number(req.params.id));
    if (!result) return reply.status(404).send({ error: 'Исполнитель не найден' });
    return result;
  });

  app.post('/api/executors', async (req, reply) => {
    const data = createExecutorSchema.parse(req.body);
    return reply.status(201).send(await repo.create(data));
  });

  app.put<{ Params: { id: string } }>('/api/executors/:id', async (req, reply) => {
    const data = updateExecutorSchema.parse(req.body);
    const result = await repo.update(Number(req.params.id), data);
    if (!result) return reply.status(404).send({ error: 'Исполнитель не найден' });
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/executors/:id/invite', async (req, reply) => {
    const result = await repo.createInvite(Number(req.params.id));
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/executors/:id/status', async (req, reply) => {
    const { status } = setExecutorStatusSchema.parse(req.body);
    const result = await repo.setStatus(Number(req.params.id), status);
    if (!result) return reply.status(404).send({ error: 'Исполнитель не найден' });
    return result;
  });
}
