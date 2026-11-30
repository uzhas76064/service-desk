import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createNaryadSchema, updateNaryadSchema, changeStatusSchema, listNaryadsSchema, grabNaryadSchema,
} from '@service-desk/shared';
import type { NaryadService } from '../services/naryad.service.js';
import { VersionConflictError, InvalidTransitionError } from '../repos/errors.js';
import { getSession } from '../auth.js';
import type { IUserRepo } from '../repos/interfaces.js';

function getActor(req: FastifyRequest) {
  const user = getSession(req);
  return { type: 'user' as const, id: user.userId };
}

export function naryadRoutes(app: FastifyInstance, service: NaryadService, users: IUserRepo) {
  app.get('/api/naryads', async (req, reply) => {
    const filter = listNaryadsSchema.parse(req.query);
    return service.list(filter);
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

  app.post('/api/naryads', async (req, reply) => {
    const data = createNaryadSchema.parse(req.body);
    const result = await service.create(data, getActor(req));
    return reply.status(201).send(result);
  });

  app.put<{ Params: { id: string } }>('/api/naryads/:id', async (req, reply) => {
    const data = updateNaryadSchema.parse(req.body);
    try {
      return await service.update(Number(req.params.id), data, getActor(req));
    } catch (e) {
      if (e instanceof VersionConflictError) return reply.status(409).send({ error: e.message });
      throw e;
    }
  });

  app.post<{ Params: { id: string } }>('/api/naryads/:id/status', async (req, reply) => {
    const data = changeStatusSchema.parse(req.body);
    try {
      return await service.changeStatus(Number(req.params.id), data, getActor(req));
    } catch (e) {
      if (e instanceof VersionConflictError) return reply.status(409).send({ error: e.message });
      if (e instanceof InvalidTransitionError) return reply.status(422).send({ error: e.message });
      if (e instanceof Error) return reply.status(400).send({ error: e.message });
      throw e;
    }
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
