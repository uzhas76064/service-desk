import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { extractCookie, loginAsAdmin } from '../test-utils.js';

it('исполнитель входит, создаёт наряд и может взять его только один раз', async () => {
  const app = await buildApp({ repo: 'memory' });
  try {
    const admin = { cookie: await loginAsAdmin(app) };
    const executor = await app.inject({
      method: 'POST', url: '/api/executors', headers: admin,
      payload: { full_name: 'Максим — тестовый исполнитель' },
    });
    expect(executor.statusCode).toBe(201);
    const executorId = executor.json().id;
    const credentials = { login: 'maxim-test-web', password: randomBytes(18).toString('hex') };
    const accountUrl = `/api/executors/${executorId}/account`;
    const created = await app.inject({ method: 'POST', url: accountUrl, headers: admin, payload: credentials });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ id: expect.any(Number), login: credentials.login });

    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: credentials });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toMatchObject({ executor_id: executorId, role: 'manager' });
    const headers = { cookie: extractCookie(login) };
    const denied = await app.inject({ method: 'POST', url: accountUrl, headers, payload: credentials });
    expect(denied.statusCode).toBe(403);

    const order = await app.inject({
      method: 'POST', url: '/api/naryads', headers, payload: { title: 'Проверка самоназначения' },
    });
    expect(order.statusCode).toBe(201);
    expect(order.json().created_by).toBe(created.json().id);
    const orderUrl = `/api/naryads/${order.json().id}`;
    const claim = () => app.inject({ method: 'POST', url: `${orderUrl}/grab-self`, headers });
    const attempts = await Promise.all([claim(), claim()]);
    expect(attempts.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    const accepted = attempts.find((response) => response.statusCode === 200)!.json();
    expect(accepted).toMatchObject({ status: 'accepted', executor_id: executorId });
    expect(accepted.events.at(-1)).toMatchObject({ actor_type: 'executor', actor_id: executorId });

    const started = await app.inject({
      method: 'POST', url: `${orderUrl}/status`, headers,
      payload: { status: 'in_progress', version: accepted.version },
    });
    expect(started.statusCode).toBe(200);
    const done = await app.inject({
      method: 'POST', url: `${orderUrl}/status`, headers,
      payload: { status: 'done', version: started.json().version, resolution: 'Проверка выполнена' },
    });
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ status: 'done', executor_id: executorId });
    expect(done.json().events.at(-1)).toMatchObject({ actor_type: 'user', actor_id: created.json().id });
    const detail = await app.inject({ method: 'GET', url: orderUrl, headers: admin });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().events.at(-1)).toMatchObject({ actor_name: 'Максим — тестовый исполнитель' });
  } finally {
    await app.close();
  }
});
