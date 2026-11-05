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

describe('GET /api/executors', () => {
  it('returns list of executors', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/executors', ...auth() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toBeInstanceOf(Array);
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]).toHaveProperty('full_name');
    expect(body[0]).toHaveProperty('status');
  });
});

describe('POST /api/executors', () => {
  it('creates a new executor', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { full_name: 'Тестовый Исполнитель', phone: '+79161234567', zone: 'Восток' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.full_name).toBe('Тестовый Исполнитель');
    expect(body.phone).toBe('+79161234567');
    expect(body.zone).toBe('Восток');
    expect(body.status).toBe('invited');
  });

  it('validates required full_name', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { phone: '+79161234567' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('PUT /api/executors/:id', () => {
  it('updates executor fields', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { full_name: 'Для обновления' },
    });
    const ex = create.json();

    const res = await app.inject({
      method: 'PUT', url: `/api/executors/${ex.id}`, ...auth(),
      payload: { full_name: 'Обновлённый', zone: 'Запад' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().full_name).toBe('Обновлённый');
    expect(res.json().zone).toBe('Запад');
  });
});

describe('POST /api/executors/:id/invite', () => {
  it('generates invite token', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/executors/1/invite', ...auth(),
      payload: {},
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.token).toBeDefined();
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBeGreaterThan(10);
    expect(body.expires).toBeDefined();
  });
});

describe('POST /api/executors/:id/status', () => {
  it('disables an executor', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { full_name: 'Для отключения' },
    });
    const ex = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/executors/${ex.id}/status`, ...auth(),
      payload: { status: 'disabled' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('disabled');
  });

  it('re-enables a disabled executor', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { full_name: 'Для включения' },
    });
    const ex = create.json();

    await app.inject({
      method: 'POST', url: `/api/executors/${ex.id}/status`, ...auth(),
      payload: { status: 'disabled' },
    });

    const res = await app.inject({
      method: 'POST', url: `/api/executors/${ex.id}/status`, ...auth(),
      payload: { status: 'active' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('active');
  });
});
