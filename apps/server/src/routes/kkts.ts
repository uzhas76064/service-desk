import type { FastifyInstance } from 'fastify';
import { saveKktSchema } from '@service-desk/shared';
import { requireAdmin } from '../auth.js';
import type { KktRepo } from '../repos/kkt.repo.js';

export function kktRoutes(app: FastifyInstance, repo: KktRepo) {
  const adminOnly = { preHandler: requireAdmin };
  app.get('/api/kkts', () => repo.list());
  app.post('/api/kkts', adminOnly, async (req, reply) => {
    const { name } = saveKktSchema.parse(req.body);
    const result = await repo.create(name);
    if (result === 'duplicate') return reply.code(409).send({ error: 'ККТ с таким названием уже есть в списке' });
    return reply.code(201).send(result);
  });
  app.put<{ Params: { id: string } }>('/api/kkts/:id', adminOnly, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(400).send({ error: 'Некорректный номер ККТ' });
    const { name } = saveKktSchema.parse(req.body);
    const result = await repo.update(id, name);
    if (result === 'duplicate') return reply.code(409).send({ error: 'ККТ с таким названием уже есть в списке' });
    if (!result) return reply.code(404).send({ error: 'ККТ не найдена' });
    return result;
  });
}
