import jwt from 'jsonwebtoken';
import type { FastifyRequest, FastifyReply } from 'fastify';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const COOKIE_NAME = 'sd_token';
const COOKIE_MAX_AGE = 8 * 60 * 60;

export interface JwtPayload {
  userId: number;
  role: 'admin' | 'manager';
  executorId?: number | null;
}

export function getSession(req: FastifyRequest): JwtPayload {
  return (req as FastifyRequest & { user: JwtPayload }).user;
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

export function requireAuth(req: FastifyRequest, reply: FastifyReply, done: () => void): void {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    reply.status(401).send({ error: 'Не авторизован' });
    return;
  }
  try {
    const payload = verifyToken(token);
    (req as any).user = payload;
    done();
  } catch {
    reply.status(401).send({ error: 'Сессия истекла' });
  }
}
