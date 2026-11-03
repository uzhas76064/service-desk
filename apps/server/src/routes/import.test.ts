import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let cookie: string;

function extractCookie(res: any): string {
  const raw = Array.isArray(res.headers['set-cookie']) ? res.headers['set-cookie'][0] : res.headers['set-cookie'];
  return raw.split(';')[0];
}

beforeAll(async () => {
  app = await buildApp() as any;
  await app.ready();
  const login = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'admin', password: 'admin123' },
  });
  cookie = extractCookie(login);
});

afterAll(async () => {
  await app.close();
});

function buildCsvPayload(csv: string, filename = 'test.csv', mapping?: Record<string, string>) {
  const boundary = '----FormBoundary123';
  let body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n`;
  if (mapping) {
    body += `--${boundary}\r\nContent-Disposition: form-data; name="mapping"\r\n\r\n${JSON.stringify(mapping)}\r\n`;
  }
  body += `--${boundary}--\r\n`;
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

describe('POST /api/import/parse', () => {
  it('parses CSV and suggests mapping', async () => {
    const csv = 'Название,Адрес,Телефон\nТест1,Москва,+79161112233\nТест2,СПб,+79164445566';
    const { body, contentType } = buildCsvPayload(csv);

    const res = await app.inject({
      method: 'POST',
      url: '/api/import/parse',
      headers: { cookie, 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.headers).toEqual(['Название', 'Адрес', 'Телефон']);
    expect(data.preview).toHaveLength(2);
    expect(data.suggestedMapping['Название']).toBe('title');
    expect(data.suggestedMapping['Адрес']).toBe('address');
    expect(data.suggestedMapping['Телефон']).toBe('phone');
  });

  it('requires auth', async () => {
    const { body, contentType } = buildCsvPayload('a,b\n1,2');
    const res = await app.inject({
      method: 'POST',
      url: '/api/import/parse',
      headers: { 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /api/import/run', () => {
  it('imports CSV rows as naryads', async () => {
    const csv = 'Место,Организация,Дата\nНаряд импорт 1,ООО Тест,2025-03-15\nНаряд импорт 2,ИП Иванов,2025-03-16';
    const mapping = { 'Место': 'title', 'Организация': 'org_name', 'Дата': 'planned_date' };
    const { body, contentType } = buildCsvPayload(csv, 'test.csv', mapping);

    const res = await app.inject({
      method: 'POST',
      url: '/api/import/run',
      headers: { cookie, 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const batch = res.json();
    expect(batch.rows_total).toBe(2);
    expect(batch.rows_ok).toBe(2);
    expect(batch.rows_failed).toBe(0);
    expect(batch.filename).toBe('test.csv');
  });

  it('reports errors for rows without title', async () => {
    const csv = 'Место,Адрес\n,Москва\nНаряд OK,СПб';
    const mapping = { 'Место': 'title', 'Адрес': 'address' };
    const { body, contentType } = buildCsvPayload(csv, 'errors.csv', mapping);

    const res = await app.inject({
      method: 'POST',
      url: '/api/import/run',
      headers: { cookie, 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    const batch = res.json();
    expect(batch.rows_total).toBe(2);
    expect(batch.rows_ok).toBe(1);
    expect(batch.rows_failed).toBe(1);
    expect(batch.errors[0].row).toBe(2);
    expect(batch.errors[0].field).toBe('title');
  });
});

describe('GET /api/import/batches', () => {
  it('lists past import batches', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/import/batches',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.length).toBeGreaterThan(0);
    expect(data[0]).toHaveProperty('filename');
  });
});
