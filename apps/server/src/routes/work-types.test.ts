import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import type { FastifyInstance } from 'fastify';
import { loginAsAdmin } from '../test-utils.js';

let app: FastifyInstance;
let cookie: string;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
  cookie = await loginAsAdmin(app);
});

afterAll(async () => {
  await app.close();
});

function auth() {
  return { headers: { cookie } };
}

describe('GET /api/work-types', () => {
  it('returns sorted list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/work-types', ...auth() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toBeInstanceOf(Array);
    expect(body.length).toBeGreaterThan(0);
    for (let i = 1; i < body.length; i++) {
      expect(body[i].sort).toBeGreaterThanOrEqual(body[i - 1].sort);
    }
  });
});

describe('POST /api/work-types', () => {
  it('creates a work type', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/work-types', ...auth(),
      payload: { name: 'Тестовый вид', coefficient: 1.5, sort: 100 },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.name).toBe('Тестовый вид');
    expect(body.coefficient).toBe(1.5);
    expect(body.sort).toBe(100);
    expect(body.active).toBe(true);
  });

  it('validates required name', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/work-types', ...auth(),
      payload: { coefficient: 1 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('PUT /api/work-types/:id', () => {
  it('updates a work type', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/work-types', ...auth(),
      payload: { name: 'Для обновления', coefficient: 1 },
    });
    const wt = create.json();

    const res = await app.inject({
      method: 'PUT', url: `/api/work-types/${wt.id}`, ...auth(),
      payload: { name: 'Обновлённый', coefficient: 2, active: false },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe('Обновлённый');
    expect(res.json().coefficient).toBe(2);
    expect(res.json().active).toBe(false);
  });
});
