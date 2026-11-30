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

describe('NaryadService — full lifecycle', () => {
  it('create with executor auto-assigns status', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: { title: 'Авто-назначение', executor_id: 1 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('assigned');
    expect(res.json().executor_id).toBe(1);
  });

  it('on_hold and back to accepted', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: { title: 'Пауза', executor_id: 1 },
    });
    let n = create.json();

    let res = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'accepted', version: n.version },
    });
    n = res.json();

    res = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'on_hold', version: n.version, hold_reason: 'Ждём запчасти' },
    });
    n = res.json();
    expect(n.status).toBe('on_hold');
    expect(n.hold_reason).toBe('Ждём запчасти');

    res = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'accepted', version: n.version },
    });
    expect(res.json().status).toBe('accepted');
  });

  it('cancelled is terminal — no further transitions', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: { title: 'Отмена финальна' },
    });
    let n = create.json();

    let res = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'cancelled', version: n.version, cancel_reason: 'Тест' },
    });
    n = res.json();
    expect(n.status).toBe('cancelled');

    res = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'new', version: n.version },
    });
    expect(res.statusCode).toBe(422);
  });

  it('date range filter works', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: { title: 'Дата фильтр', planned_date: '2025-06-15' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/naryads?date_from=2025-06-01&date_to=2025-06-30&per_page=100',
      ...auth(),
    });
    const body = res.json();
    for (const n of body.data) {
      expect(n.planned_date).toBeTruthy();
    }
  });

  it('work items are returned with naryad detail', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: {
        title: 'С видами работ',
        work_items: [
          { work_type_id: 1, qty: 2 },
          { work_type_id: 2, qty: 1 },
        ],
      },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'GET',
      url: `/api/naryads/${n.id}`,
      ...auth(),
    });
    const detail = res.json();
    expect(detail.work_items).toHaveLength(2);
    expect(detail.work_items[0].work_type_id).toBe(1);
    expect(detail.work_items[0].qty).toBe(2);
  });
});
