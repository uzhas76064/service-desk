import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  createNaryadSchema, updateNaryadSchema, changeStatusSchema, listNaryadsSchema, grabNaryadSchema,
} from '@service-desk/shared';
import type { NaryadService } from '../services/naryad.service.js';
import { VersionConflictError, InvalidTransitionError } from '../repos/errors.js';
import type { JwtPayload } from '../auth.js';

function getActor(req: FastifyRequest) {
  const user = (req as any).user as JwtPayload;
  return { type: 'user' as const, id: user.userId };
}

export function naryadRoutes(app: FastifyInstance, service: NaryadService) {
  app.get('/api/naryads', async (req, reply) => {
    const filter = listNaryadsSchema.parse(req.query);
    return service.list(filter);
  });

  app.get<{ Params: { id: string } }>('/api/naryads/:id', async (req, reply) => {
    const result = await service.getById(Number(req.params.id));
    if (!result) return reply.status(404).send({ error: 'Наряд не найден' });
    return result;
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

  app.post<{ Params: { id: string } }>('/api/naryads/:id/grab', async (req, reply) => {
    const { executor_id } = grabNaryadSchema.parse(req.body);
    const result = await service.grabFromPool(Number(req.params.id), executor_id);
    if (!result) return reply.status(409).send({ error: 'Наряд уже занят или недоступен' });
    return result;
  });
}
