import type { FastifyInstance } from 'fastify';
import type { Executor } from '@service-desk/shared';
import bcrypt from 'bcrypt';
import { createExecutorSchema, executorAccountSchema, updateExecutorSchema, setExecutorStatusSchema } from '@service-desk/shared';
import { getSession, requireAdmin } from '../auth.js';
import type { IExecutorRepo, IUserRepo } from '../repos/interfaces.js';

function publicExecutor({ invite_token: _, ...executor }: Executor) {
  return executor;
}

export function executorRoutes(app: FastifyInstance, repo: IExecutorRepo, users: IUserRepo) {
  const adminOnly = { preHandler: requireAdmin };

  app.get('/api/executors', async (req) => {
    const executors = await repo.list();
    if (getSession(req).role !== 'admin') return executors.map(publicExecutor);
    const accounts = await users.getExecutorAccountIds();
    return executors.map((executor) => ({
      ...publicExecutor(executor),
      has_web_account: accounts.has(executor.id),
    }));
  });

  app.post<{ Params: { id: string } }>('/api/executors/:id/account', adminOnly, async (req, reply) => {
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
    return publicExecutor(result);
  });

  app.post('/api/executors', adminOnly, async (req, reply) => {
    const data = createExecutorSchema.parse(req.body);
    return reply.status(201).send(await repo.create(data));
  });

  app.put<{ Params: { id: string } }>('/api/executors/:id', adminOnly, async (req, reply) => {
    const data = updateExecutorSchema.parse(req.body);
    const result = await repo.update(Number(req.params.id), data);
    if (!result) return reply.status(404).send({ error: 'Исполнитель не найден' });
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/executors/:id/invite', adminOnly, async (req, reply) => {
    const executor = await repo.getById(Number(req.params.id));
    if (!executor) return reply.code(404).send({ error: 'Исполнитель не найден' });
    const result = await repo.createInvite(Number(req.params.id));
    if (!result) return reply.code(409).send({ error: 'Telegram уже привязан к исполнителю' });
    const username = process.env.BOT_USERNAME?.trim().replace(/^@/, '');
    return {
      ...result,
      invite_url: username && /^[a-zA-Z0-9_]{5,32}$/.test(username)
        ? `https://t.me/${username}?start=${result.token}` : null,
    };
  });

  app.post<{ Params: { id: string } }>('/api/executors/:id/status', adminOnly, async (req, reply) => {
    const { status } = setExecutorStatusSchema.parse(req.body);
    const result = await repo.setStatus(Number(req.params.id), status);
    if (!result) return reply.status(404).send({ error: 'Исполнитель не найден' });
    return result;
  });
}
