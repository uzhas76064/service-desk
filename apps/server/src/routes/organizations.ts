import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createOrganizationAddressSchema, createOrganizationSchema } from '@service-desk/shared';
import { getSession } from '../auth.js';
import type { IUserRepo } from '../repos/interfaces.js';
import type { OrganizationRepo } from '../repos/organization.repo.js';

export function organizationRoutes(app: FastifyInstance, repo: OrganizationRepo, users: IUserRepo) {
  const adminOnly = {
    async preHandler(req: FastifyRequest, reply: FastifyReply) {
      const user = await users.getById(getSession(req).userId);
      if (!user?.active || user.role !== 'admin') {
        return reply.status(403).send({ error: 'Доступно только администратору' });
      }
    },
  };
  app.get('/api/organizations', () => repo.list());
  app.post('/api/organizations', adminOnly, async (req, reply) => {
    const { name } = createOrganizationSchema.parse(req.body);
    return reply.code(201).send(await repo.create(name));
  });
  app.post<{ Params: { id: string } }>('/api/organizations/:id/addresses', adminOnly, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(400).send({ error: 'Некорректный номер организации' });
    const { address } = createOrganizationAddressSchema.parse(req.body);
    const entry = await repo.addAddress(id, address);
    if (!entry) return reply.code(404).send({ error: 'Организация не найдена' });
    if (entry === 'duplicate') return reply.code(409).send({ error: 'Этот адрес уже есть у организации' });
    return reply.code(201).send(entry);
  });
}
