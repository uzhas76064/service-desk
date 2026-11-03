import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/templates', () => {
  it('returns list of templates', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/templates' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toBeInstanceOf(Array);
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]).toHaveProperty('name');
    expect(body[0]).toHaveProperty('payload');
  });
});

describe('POST /api/templates', () => {
  it('creates a template', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/templates',
      payload: { name: 'Тестовый шаблон', payload: { title: 'Тест', is_onsite: true } },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.name).toBe('Тестовый шаблон');
    expect(body.payload.title).toBe('Тест');
  });
});

describe('PUT /api/templates/:id', () => {
  it('updates a template', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/templates',
      payload: { name: 'Для обновления', payload: {} },
    });
    const tpl = create.json();

    const res = await app.inject({
      method: 'PUT', url: `/api/templates/${tpl.id}`,
      payload: { name: 'Обновлённый', payload: { title: 'Новое' } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe('Обновлённый');
  });
});

describe('DELETE /api/templates/:id', () => {
  it('deletes a template', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/templates',
      payload: { name: 'Для удаления', payload: {} },
    });
    const tpl = create.json();

    const res = await app.inject({ method: 'DELETE', url: `/api/templates/${tpl.id}` });
    expect(res.statusCode).toBe(200);

    const get = await app.inject({ method: 'GET', url: '/api/templates' });
    const all = get.json();
    expect(all.find((t: any) => t.id === tpl.id)).toBeUndefined();
  });
});
