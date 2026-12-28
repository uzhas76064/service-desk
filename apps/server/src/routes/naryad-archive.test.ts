import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';

let app: Awaited<ReturnType<typeof buildApp>>;
const headers = { cookie: 'sd_token=' + signToken({ userId: 2, role: 'manager' }) };

beforeEach(async () => { app = await buildApp({ repo: 'memory' }); });
afterEach(async () => { await app.close(); });

async function create(planned_date: string | null = '2020-01-01') {
  const response = await app.inject({
    method: 'POST', url: '/api/naryads', headers,
    payload: { title: 'Архивный тест', executor_id: 1, planned_date },
  });
  expect(response.statusCode).toBe(201);
  return response.json();
}

async function change(order: { id: number; version: number }, status: string) {
  const response = await app.inject({
    method: 'POST', url: `/api/naryads/${order.id}/status`, headers,
    payload: { status, version: order.version, resolution: 'Работа выполнена', cancel_reason: 'Отмена работ' },
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function list(query = '') {
  const response = await app.inject({ url: `/api/naryads?search=Архивный+тест${query}`, headers });
  expect(response.statusCode).toBe(200);
  return response.json();
}

it('переносит завершённый наряд в архив и возвращает в рабочий список при возобновлении', async () => {
  let order = await create();
  expect((await list()).data.map((row: { id: number }) => row.id)).toEqual([order.id]);
  expect((await list('&scope=archive')).total).toBe(0);
  for (const status of ['accepted', 'in_progress', 'done']) order = await change(order, status);

  for (const scope of ['', '&scope=active', '&scope=current']) {
    expect((await list(scope)).total).toBe(0);
  }
  expect((await list('&scope=active&status=done')).total).toBe(0);
  expect((await list('&scope=archive')).data).toMatchObject([{ id: order.id, status: 'done' }]);
  const detail = await app.inject({ url: `/api/naryads/${order.id}`, headers });
  expect(detail.json()).toMatchObject({ id: order.id, resolution: 'Работа выполнена' });
  expect(detail.json().events.at(-1).to_status).toBe('done');

  order = await change(order, 'in_progress');
  expect((await list('&scope=archive')).total).toBe(0);
  expect((await list()).data).toMatchObject([{ id: order.id, status: 'in_progress' }]);
});

it('архивирует отменённые наряды и применяет фильтры и пагинацию только к архиву', async () => {
  const first = await change(await create('2020-01-01'), 'cancelled');
  const second = await change(await create('2035-01-01'), 'cancelled');
  await create(null);

  const page = await list('&scope=archive&per_page=1&sort_by=id&sort_dir=desc');
  expect(page).toMatchObject({ total: 2, page: 1, per_page: 1, data: [{ id: second.id }] });
  expect((await list('&scope=archive&per_page=1&sort_by=id&sort_dir=desc&page=2')).data)
    .toMatchObject([{ id: first.id }]);
  expect((await list('&scope=archive&date_to=2020-01-01&executor_id=1')).data)
    .toMatchObject([{ id: first.id }]);
  expect((await list('&scope=archive&status=done')).total).toBe(0);
  expect((await list('&scope=archive&status=new')).total).toBe(0);
  expect((await list('&scope=archive&executor_id=2')).total).toBe(0);
  expect((await list()).total).toBe(1);
});

it('показывает открытые наряды за все даты и требует вход для архива', async () => {
  const orders = [await create('2020-01-01'), await create('2035-01-01'), await create(null)];
  const active = await list('&scope=active');
  expect(active.total).toBe(3);
  expect(active.data.map((row: { id: number }) => row.id).sort()).toEqual(orders.map((row) => row.id).sort());
  const response = await app.inject({ url: '/api/naryads?scope=archive' });
  expect(response.statusCode).toBe(401);
  expect(response.headers['www-authenticate']).toBeUndefined();
});
