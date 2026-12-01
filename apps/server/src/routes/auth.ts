import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcrypt';
import { loginSchema } from '@service-desk/shared';
import type { IUserRepo } from '../repos/interfaces.js';
import { getSession, signToken, setAuthCookie, clearAuthCookie } from '../auth.js';
import type { SessionUser, User } from '@service-desk/shared';
import { randomBytes } from 'node:crypto';

const seedAdminHash = '$2b$10$dgl4k6cittCgr0OYBpb5guc4xLFhTLjBP5GCOSF9qxR2YuFx1FJEW';
const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

function sessionUser(user: User): SessionUser {
  const { id, login, full_name, role, executor_id } = user;
  return { id, login, full_name, role, executor_id: executor_id ?? null };
}

const LOGIN_ATTEMPTS = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const CLEANUP_INTERVAL = 60 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of LOGIN_ATTEMPTS) {
    if (entry.resetAt < now) LOGIN_ATTEMPTS.delete(ip);
  }
}, CLEANUP_INTERVAL).unref();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = LOGIN_ATTEMPTS.get(ip);
  if (!entry || entry.resetAt < now) {
    LOGIN_ATTEMPTS.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_ATTEMPTS) return false;
  entry.count++;
  return true;
}

export function authRoutes(app: FastifyInstance, userRepo: IUserRepo) {
  app.post('/api/auth/login', async (req, reply) => {
    const ip = req.ip;
    if (!checkRateLimit(ip)) {
      return reply.status(429).send({ error: 'Слишком много попыток. Попробуйте через 15 минут.' });
    }

    const { login, password } = loginSchema.parse(req.body);
    const user = await userRepo.getByLogin(login);

    const valid = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
    if (!valid || !user || (process.env.NODE_ENV === 'production' && user.password_hash === seedAdminHash)) {
      return reply.status(401).send({ error: 'Неверный логин или пароль' });
    }

    const token = signToken({ userId: user.id, role: user.role, executorId: user.executor_id });
    setAuthCookie(reply, token);

    return sessionUser(user);
  });

  app.post('/api/auth/logout', async (_req, reply) => {
    clearAuthCookie(reply);
    return { ok: true };
  });

  app.get('/api/auth/me', async (req) => {
    const { userId } = getSession(req);
    const user = await userRepo.getById(userId);
    if (!user?.active) throw { statusCode: 401, message: 'Пользователь не найден' };
    return sessionUser(user);
  });
}
