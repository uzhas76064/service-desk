import jwt from 'jsonwebtoken';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { IUserRepo } from './repos/interfaces.js';
import type { SessionUser, User } from '@service-desk/shared';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const COOKIE_NAME = 'sd_token';
const COOKIE_MAX_AGE = 8 * 60 * 60;

export function requireProductionSecret() {
  if (process.env.NODE_ENV === 'production' &&
      (!process.env.JWT_SECRET || JWT_SECRET.length < 32 || JWT_SECRET === 'change-me-in-production')) {
    throw new Error('Задайте собственный JWT_SECRET длиной не менее 32 символов');
  }
}

export interface JwtPayload {
  userId: number;
  role: 'admin' | 'manager';
  executorId?: number | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: JwtPayload;
    sessionUser: SessionUser;
  }
}

export function getSession(req: FastifyRequest): JwtPayload {
  return req.user;
}

export function sessionUser(user: User): SessionUser {
  const { id, login, full_name, role, executor_id } = user;
  return { id, login, full_name, role, executor_id: executor_id ?? null };
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

export function setAuthCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
  });
}

export function clearAuthCookie(reply: FastifyReply): void {
  reply.clearCookie(COOKIE_NAME, { path: '/' });
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply, users: IUserRepo) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    return reply.status(401).send({ error: 'Не авторизован' });
  }
  let payload: JwtPayload;
  try {
    payload = verifyToken(token);
  } catch {
    return reply.status(401).send({ error: 'Сессия истекла' });
  }
  if (!Number.isSafeInteger(payload?.userId) || payload.userId <= 0) {
    return reply.status(401).send({ error: 'Не авторизован' });
  }
  const user = await users.getById(payload.userId);
  if (!user?.active) return reply.status(401).send({ error: 'Пользователь недоступен' });
  req.user = { userId: user.id, role: user.role, executorId: user.executor_id };
  req.sessionUser = sessionUser(user);
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  if (getSession(req).role !== 'admin') {
    return reply.status(403).send({ error: 'Доступно только администратору' });
  }
}

export async function requireOrderCreator(req: FastifyRequest, reply: FastifyReply) {
  if (getSession(req).executorId != null) {
    return reply.code(403).send({ error: 'Исполнители не могут создавать наряды' });
  }
}
