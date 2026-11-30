import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcrypt';
import { createExecutorSchema, executorAccountSchema, updateExecutorSchema, setExecutorStatusSchema } from '@service-desk/shared';
import { getSession } from '../auth.js';
import type { IExecutorRepo, IUserRepo } from '../repos/interfaces.js';

export function executorRoutes(app: FastifyInstance, repo: IExecutorRepo, users: IUserRepo) {
  app.get('/api/executors', async () => repo.list());

  app.post<{ Params: { id: string } }>('/api/executors/:id/account', async (req, reply) => {
    const admin = await users.getById(getSession(req).userId);
    if (!admin?.active || admin.role !== 'admin') {
      return reply.status(403).send({ error: 'Доступно только администратору' });
    }

    const { login, password } = executorAccountSchema.parse(req.body);
    const executor = await repo.getById(Number(req.params.id));
    if (!executor) return reply.status(404).send({ error: 'Исполнитель не найден' });

    const user = await users.createExecutorAccount({
      login,
      password_hash: await bcrypt.hash(password, 12),
      full_name: executor.full_name,
      executor_id: executor.id,
    });
    if (!user) return reply.status(409).send({ error: 'Логин занят или у исполнителя уже есть вход в панель' });
    return reply.status(201).send({ id: user.id, login: user.login });
  });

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
