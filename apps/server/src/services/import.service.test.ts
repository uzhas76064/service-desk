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

describe('ImportService — parseDate via CSV import', () => {
  it('parses DD.MM.YYYY date in CSV', async () => {
    const csv = 'Название,Дата\nТест парсинг,15.01.2024\n';
    const buf = Buffer.from(csv, 'utf-8');

    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', buf, { filename: 'test.csv', contentType: 'text/csv' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/import/parse',
      ...auth(),
      payload: form.getBuffer(),
      headers: {
        ...form.getHeaders(),
        cookie,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.headers).toContain('Название');
    expect(body.headers).toContain('Дата');
    expect(body.suggestedMapping['Название']).toBe('title');
    expect(body.suggestedMapping['Дата']).toBe('planned_date');
  });

  it('imports CSV rows and counts results', async () => {
    const csv = 'Название,Организация,Адрес\nНаряд один,ООО Тест,ул.Мира 1\nНаряд два,ООО Пример,ул.Ленина 5\n,,,\n';
    const buf = Buffer.from(csv, 'utf-8');

    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', buf, { filename: 'import.csv', contentType: 'text/csv' });
    form.append('mapping', JSON.stringify({
      'Название': 'title',
      'Организация': 'org_name',
      'Адрес': 'address',
    }));

    const res = await app.inject({
      method: 'POST',
      url: '/api/import/run',
      ...auth(),
      payload: form.getBuffer(),
      headers: {
        ...form.getHeaders(),
        cookie,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.rows_total).toBe(2);
    expect(body.rows_ok).toBe(2);
    expect(body.rows_failed).toBe(0);
  });
});
