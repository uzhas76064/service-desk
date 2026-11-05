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

describe('E2E: complete naryad lifecycle', () => {
  it('create → assign → accept → work → done', async () => {
    // 1. Create naryad
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/naryads',
      ...auth(),
      payload: {
        title: 'E2E Замена ФН',
        org_name: 'ООО Ромашка',
        address: 'ул. Тестовая, 10',
        phone: '89001234567',
        planned_date: '2025-07-01',
        is_onsite: true,
        work_items: [{ work_type_id: 1, qty: 1 }],
      },
    });
    expect(createRes.statusCode).toBe(201);
    let n = createRes.json();
    expect(n.status).toBe('new');
    expect(n.phone).toBe('+79001234567');

    // 2. Assign to executor
    const assignRes = await app.inject({
      method: 'PUT',
      url: `/api/naryads/${n.id}`,
      ...auth(),
      payload: { executor_id: 1, version: n.version },
    });
    n = assignRes.json();
    expect(n.status).toBe('assigned');
    expect(n.executor_id).toBe(1);

    // 3. Accept
    let statusRes = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'accepted', version: n.version },
    });
    n = statusRes.json();
    expect(n.status).toBe('accepted');

    // 4. Start work
    statusRes = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'in_progress', version: n.version },
    });
    n = statusRes.json();
    expect(n.status).toBe('in_progress');

    // 5. Complete
    statusRes = await app.inject({
      method: 'POST',
      url: `/api/naryads/${n.id}/status`,
      ...auth(),
      payload: { status: 'done', version: n.version, resolution: 'ФН заменён' },
    });
    n = statusRes.json();
    expect(n.status).toBe('done');
    expect(n.resolution).toBe('ФН заменён');
    expect(n.done_at).toBeTruthy();

    // 6. Verify full detail
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/naryads/${n.id}`,
      ...auth(),
    });
    const detail = detailRes.json();
    expect(detail.events.length).toBeGreaterThanOrEqual(4);
    expect(detail.work_items).toHaveLength(1);
  });
});

describe('E2E: executor management', () => {
  it('create executor → invite → list', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/executors',
      ...auth(),
      payload: { full_name: 'E2E Исполнитель', phone: '89009876543' },
    });
    expect(createRes.statusCode).toBe(201);
    const executor = createRes.json();
    expect(executor.full_name).toBe('E2E Исполнитель');
    expect(executor.status).toBe('invited');

    const inviteRes = await app.inject({
      method: 'POST',
      url: `/api/executors/${executor.id}/invite`,
      ...auth(),
    });
    expect(inviteRes.statusCode).toBe(200);
    const invite = inviteRes.json();
    expect(invite.token).toBeTruthy();
    expect(invite.expires).toBeTruthy();

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/executors',
      ...auth(),
    });
    const executors = listRes.json();
    expect(executors.some((e: any) => e.id === executor.id)).toBe(true);
  });
});

describe('E2E: work types CRUD', () => {
  it('create and update work type', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/work-types',
      ...auth(),
      payload: { name: 'E2E Вид работы', coefficient: 1.5 },
    });
    expect(createRes.statusCode).toBe(201);
    const wt = createRes.json();

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/work-types/${wt.id}`,
      ...auth(),
      payload: { name: 'E2E Обновлённый', coefficient: 2.0 },
    });
    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.json().name).toBe('E2E Обновлённый');
    expect(updateRes.json().coefficient).toBe(2);
  });
});

describe('E2E: templates CRUD', () => {
  it('create, update, delete template', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/templates',
      ...auth(),
      payload: {
        name: 'E2E Шаблон',
        payload: {
          title: 'Замена ФН',
          is_onsite: true,
          work_items: [{ work_type_id: 1, qty: 1 }],
        },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const tpl = createRes.json();

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/templates/${tpl.id}`,
      ...auth(),
      payload: { name: 'E2E Обновлённый шаблон', payload: tpl.payload },
    });
    expect(updateRes.statusCode).toBe(200);

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/api/templates/${tpl.id}`,
      ...auth(),
    });
    expect(deleteRes.statusCode).toBe(200);
  });
});

describe('E2E: auth flow', () => {
  it('login → me → logout → me fails', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'admin', password: 'admin123' },
    });
    expect(loginRes.statusCode).toBe(200);
    const setCookie = loginRes.headers['set-cookie'];
    const ck = (Array.isArray(setCookie) ? setCookie[0] : setCookie as string).split(';')[0];

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: ck },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().login).toBe('admin');

    await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: ck },
    });

    const meAfter = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
    });
    expect(meAfter.statusCode).toBe(401);
  });

  it('rejects wrong password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { login: 'admin', password: 'wrongpassword' },
    });
    expect(res.statusCode).toBe(401);
  });
});
