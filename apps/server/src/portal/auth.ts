import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'mysql2/promise';
import type { Profile } from '@service-desk/shared';
import { PortalError, rows, write } from './store.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    portal?: boolean;
  }
  interface FastifyRequest {
    portalOwner?: number;
  }
}
const cookie = 'kkt_customer';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function account(pool: Pool, owner: number) {
  const [a] = await rows<{ profile: Profile }>(
    pool,
    'SELECT profile FROM portal_accounts WHERE id=?',
    [owner],
  );
  if (!a) throw new PortalError(401, 'Войдите в личный кабинет');
  return a.profile;
}
export function guardOrigin(req: FastifyRequest) {
  const origin = req.headers.origin;
  const allowed = process.env.PORTAL_ORIGIN || req.protocol + '://' + req.host;
  if ((origin && origin !== allowed) || req.headers['sec-fetch-site'] === 'cross-site')
    throw new PortalError(403, 'Недопустимый источник запроса');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-portal-action'] !== '1')
    throw new PortalError(403, 'Обновите страницу');
}
export function portalAuth(app: FastifyInstance, pool: Pool) {
  const rates = new Map<string, { n: number; until: number }>();
  const cookieOptions = {
    path: '/api/portal',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'strict' as const,
  };
  let cleaning: Promise<unknown> | undefined;
  const cleanup = setInterval(() => {
    for (const [key, rate] of rates) if (rate.until <= Date.now()) rates.delete(key);
    if (cleaning) return;
    cleaning = write(pool, 'DELETE FROM portal_sessions WHERE expires<=UTC_TIMESTAMP()')
      .catch(() => console.warn('portal_session_cleanup_failed'))
      .finally(() => { cleaning = undefined; });
  }, 60000);
  cleanup.unref();
  app.addHook('onClose', async () => {
    clearInterval(cleanup);
    await cleaning;
  });
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    guardOrigin(req);
    const login = req.routeOptions.url === '/api/portal/login';
    const key = (login ? 'login:' : 'api:') + req.ip;
    const window = login ? 900000 : 60000;
    let rate = rates.get(key);
    if (!rate || rate.until <= Date.now()) {
      rate = { n: 0, until: Date.now() + window };
      rates.set(key, rate);
    }
    if (++rate.n > (login ? 10 : 300))
      throw new PortalError(429, 'Слишком много запросов. Попробуйте позже');
    if (login) return;
    const token = req.cookies[cookie];
    const [session] = token
      ? await rows<{ account_id: number }>(
          pool,
          'SELECT account_id FROM portal_sessions WHERE token=? AND expires>UTC_TIMESTAMP()',
          [digest(token)],
        )
      : [];
    if (!session) throw new PortalError(401, 'Войдите в личный кабинет');
    req.portalOwner = session.account_id;
  });
  const dummy = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);
  app.post('/login', async (req, reply) => {
    const data = z
      .object({ login: z.string().trim().min(1).max(64), password: z.string().min(1).max(128) })
      .parse(req.body);
    const [a] = await rows<{ id: number; password_hash: string }>(
      pool,
      'SELECT id,password_hash FROM portal_accounts WHERE login=?',
      [data.login],
    );
    const valid = await bcrypt.compare(data.password, a?.password_hash ?? dummy);
    if (!valid || !a) throw new PortalError(401, 'Неверный логин или пароль');
    const token = randomBytes(32).toString('hex');
    await write(
      pool,
      'INSERT INTO portal_sessions(token,account_id,expires) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR))',
      [digest(token), a.id],
    );
    reply.setCookie(cookie, token, { ...cookieOptions, maxAge: 28800 });
    return account(pool, a.id);
  });
  app.post('/logout', async (req, reply) => {
    await write(pool, 'DELETE FROM portal_sessions WHERE token=?', [digest(req.cookies[cookie]!)]);
    reply.clearCookie(cookie, cookieOptions);
    return { ok: true };
  });
}
