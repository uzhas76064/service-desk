import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createNaryadSchema, updateNaryadSchema, changeStatusSchema, listNaryadsSchema, grabNaryadSchema,
  ACTIVE_NARYAD_STATUSES, ARCHIVED_NARYAD_STATUSES, currentNaryadPeriod,
} from '@service-desk/shared';
import type { NaryadService } from '../services/naryad.service.js';
import { getSession, requireOrderCreator } from '../auth.js';
import type { IUserRepo } from '../repos/interfaces.js';

function getActor(req: FastifyRequest) {
  const user = getSession(req);
  return { type: 'user' as const, id: user.userId };
}

export function naryadRoutes(app: FastifyInstance, service: NaryadService, users: IUserRepo) {
  app.get('/api/naryads', async (req, reply) => {
    const { scope, ...filter } = listNaryadsSchema.parse(req.query);
    if (scope === 'mine') {
      const executorId = getSession(req).executorId;
      if (executorId == null) return reply.code(403).send({ error: 'К аккаунту не привязан исполнитель' });
      return service.list({ ...filter, executor_id: executorId, statuses: ['accepted', 'in_progress'] });
    }
    if (scope === 'archive') return service.list({ ...filter, statuses: ARCHIVED_NARYAD_STATUSES });
    if (scope === 'current') return service.list({ ...filter, statuses: ACTIVE_NARYAD_STATUSES, period: currentNaryadPeriod() });
    return service.list({ ...filter, statuses: ACTIVE_NARYAD_STATUSES });
  });

  app.get<{ Params: { id: string } }>('/api/naryads/:id', async (req, reply) => {
    const result = await service.getById(Number(req.params.id));
    if (!result) return reply.status(404).send({ error: 'Наряд не найден' });
    const ids = new Set<number>();
    for (const event of result.events) {
      if (event.actor_type === 'user' && event.actor_id != null) ids.add(event.actor_id);
    }
    const names = await users.getNames([...ids]);
    return {
      ...result,
      events: result.events.map((event) => ({
        ...event,
        actor_name: event.actor_type === 'user' && event.actor_id != null
          ? names.get(event.actor_id)
          : undefined,
      })),
    };
  });

  app.post('/api/naryads', { preHandler: requireOrderCreator }, async (req, reply) => {
    const data = createNaryadSchema.parse(req.body);
    const result = await service.create(data, getActor(req));
    return reply.status(201).send(result);
  });

  app.put<{ Params: { id: string } }>('/api/naryads/:id', async (req) => {
    const data = updateNaryadSchema.parse(req.body);
    return service.update(Number(req.params.id), data, getActor(req));
  });

  app.post<{ Params: { id: string } }>('/api/naryads/:id/status', async (req) => {
    const data = changeStatusSchema.parse(req.body);
    return service.changeStatus(Number(req.params.id), data, getActor(req));
  });

  app.post<{ Params: { id: string } }>('/api/naryads/:id/grab-self', async (req, reply) => {
    const executorId = getSession(req).executorId;
    if (executorId == null) {
      return reply.status(403).send({ error: 'К аккаунту не привязан исполнитель' });
    }
    const result = await service.grabFromPool(Number(req.params.id), executorId);
    if (!result) return reply.status(409).send({ error: 'Наряд уже занят или недоступен' });
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/naryads/:id/grab', async (req, reply) => {
    const { executor_id } = grabNaryadSchema.parse(req.body);
    const result = await service.grabFromPool(Number(req.params.id), executor_id, getActor(req));
    if (!result) return reply.status(409).send({ error: 'Наряд уже занят или недоступен' });
    return result;
  });
}
