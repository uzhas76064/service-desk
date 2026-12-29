import type { FastifyInstance } from 'fastify';
import { createOrganizationAddressSchema, createOrganizationSchema } from '@service-desk/shared';
import { requireAdmin } from '../auth.js';
import type { OrganizationRepo } from '../repos/organization.repo.js';

export function organizationRoutes(app: FastifyInstance, repo: OrganizationRepo) {
  const adminOnly = { preHandler: requireAdmin };
  app.get('/api/organizations', () => repo.list());
  app.post('/api/organizations', adminOnly, async (req, reply) => {
    const data = createOrganizationSchema.parse(req.body);
    return reply.code(201).send(await repo.create(data));
  });
  app.put<{ Params: { id: string } }>('/api/organizations/:id', adminOnly, async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(400).send({ error: 'Некорректный номер организации' });
    const organization = await repo.update(id, createOrganizationSchema.parse(req.body));
    if (!organization) return reply.code(404).send({ error: 'Организация не найдена' });
    return organization;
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
