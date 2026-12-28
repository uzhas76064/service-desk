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

describe('GET /api/naryads', () => {
  it('returns paginated list', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads?per_page=5', ...auth() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toHaveLength(5);
    expect(body.total).toBeGreaterThan(5);
    expect(body.page).toBe(1);
    expect(body.per_page).toBe(5);
  });

  it('filters by status', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads?status=new&per_page=100', ...auth() });
    const body = res.json();
    for (const n of body.data) {
      expect(n.status).toBe('new');
    }
  });

  it('filters by executor_id', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads?executor_id=1&per_page=100', ...auth() });
    const body = res.json();
    for (const n of body.data) {
      expect(n.executor_id).toBe(1);
    }
  });

  it('searches by text', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads?search=Ромашка&per_page=100', ...auth() });
    const body = res.json();
    expect(body.data.length).toBeGreaterThan(0);
    for (const n of body.data) {
      const combined = `${n.title} ${n.org_name} ${n.address} ${n.phone}`.toLowerCase();
      expect(combined).toContain('ромашка');
    }
  });

  it('paginates correctly', async () => {
    const res1 = await app.inject({ method: 'GET', url: '/api/naryads?per_page=3&page=1', ...auth() });
    const res2 = await app.inject({ method: 'GET', url: '/api/naryads?per_page=3&page=2', ...auth() });
    const page1 = res1.json().data;
    const page2 = res2.json().data;
    expect(page1).toHaveLength(3);
    expect(page2).toHaveLength(3);
    const ids1 = page1.map((n: any) => n.id);
    const ids2 = page2.map((n: any) => n.id);
    expect(ids1).not.toEqual(ids2);
  });

  it('returns 401 without auth', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads' });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /api/naryads/:id', () => {
  it('returns naryad with items and events', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads/1', ...auth() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.id).toBe(1);
    expect(body.title).toBeDefined();
    expect(body.work_items).toBeInstanceOf(Array);
    expect(body.events).toBeInstanceOf(Array);
  });

  it('returns 404 for missing naryad', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/naryads/99999', ...auth() });
    expect(res.statusCode).toBe(404);
  });
});

describe('POST /api/naryads', () => {
  it('creates a new naryad', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: {
        title: 'Тестовый наряд',
        org_name: 'ООО Тест',
        address: 'ул. Тестовая, 1',
        is_onsite: true,
        work_items: [{ work_type_id: 1, qty: 2 }],
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toBeDefined();
    expect(body.title).toBe('Тестовый наряд');
    expect(body.status).toBe('new');
    expect(body.version).toBe(1);
  });

  it('accepts an omitted title and stores an empty string', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { org_name: 'ООО Тест' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().title).toBe('');
  });

  it('validates title length', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'А'.repeat(501) },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('PUT /api/naryads/:id', () => {
  it('updates naryad with correct version', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Для обновления' },
    });
    const created = create.json();

    const res = await app.inject({
      method: 'PUT', url: `/api/naryads/${created.id}`, ...auth(),
      payload: { title: 'Обновлённый наряд', version: created.version },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().title).toBe('Обновлённый наряд');
    expect(res.json().version).toBe(2);
  });

  it('returns 409 on version conflict', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Конфликт версий' },
    });
    const created = create.json();

    await app.inject({
      method: 'PUT', url: `/api/naryads/${created.id}`, ...auth(),
      payload: { title: 'Первое обновление', version: created.version },
    });

    const res = await app.inject({
      method: 'PUT', url: `/api/naryads/${created.id}`, ...auth(),
      payload: { title: 'Второе с той же версией', version: created.version },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe('POST /api/naryads/:id/status', () => {
  it('rejects acceptance without an assigned executor', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Для перехода' },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'accepted', version: n.version },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('Сначала назначьте исполнителя');
  });

  it('transitions accepted → in_progress → done', async () => {
    const executor = await app.inject({
      method: 'POST', url: '/api/executors', ...auth(),
      payload: { full_name: 'Максим — тестовый исполнитель' },
    });
    expect(executor.statusCode).toBe(201);
    const executorId = executor.json().id;
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Полный цикл', executor_id: executorId },
    });
    let n = create.json();

    let res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'accepted', version: n.version },
    });
    n = res.json();

    res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'in_progress', version: n.version },
    });
    n = res.json();
    expect(n.status).toBe('in_progress');

    res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'done', version: n.version, resolution: 'Замена ФН выполнена' },
    });
    n = res.json();
    expect(n.status).toBe('done');
    expect(n.executor_id).toBe(executorId);
    expect(n.events.at(-1)).toMatchObject({ actor_type: 'user', actor_id: 1, to_status: 'done' });
    expect(n.resolution).toBe('Замена ФН выполнена');
    expect(n.done_at).toBeDefined();
  });

  it('rejects invalid transition new → done', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Невалидный переход' },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'done', version: n.version },
    });
    expect(res.statusCode).toBe(422);
  });

  it('rejects transition with wrong version', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Конфликт версий статуса' },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'accepted', version: 999 },
    });
    expect(res.statusCode).toBe(409);
  });

  it('sets cancel_reason on cancellation', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Для отмены' },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/status`, ...auth(),
      payload: { status: 'cancelled', version: n.version, cancel_reason: 'Клиент отказался' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('cancelled');
    expect(res.json().cancel_reason).toBe('Клиент отказался');
  });
});

describe('POST /api/naryads/:id/grab', () => {
  it('grabs naryad from pool', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Для пула' },
    });
    const n = create.json();
    expect(n.status).toBe('new');
    expect(n.executor_id).toBeNull();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/grab`, ...auth(),
      payload: { executor_id: 1 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().executor_id).toBe(1);
  });

  it('fails to grab already assigned naryad', async () => {
    const create = await app.inject({
      method: 'POST', url: '/api/naryads', ...auth(),
      payload: { title: 'Уже назначен', executor_id: 2 },
    });
    const n = create.json();

    const res = await app.inject({
      method: 'POST', url: `/api/naryads/${n.id}/grab`, ...auth(),
      payload: { executor_id: 3 },
    });
    expect(res.statusCode).toBe(409);
  });
});
