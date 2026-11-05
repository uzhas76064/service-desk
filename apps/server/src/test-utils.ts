import type { FastifyInstance } from 'fastify';

export function extractCookie(res: { headers: Record<string, unknown> }): string {
  const setCookie = res.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie as string;
  return raw.split(';')[0];
}

export async function loginAsAdmin(app: FastifyInstance): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'admin', password: 'admin123' },
  });
  return extractCookie(res);
}
