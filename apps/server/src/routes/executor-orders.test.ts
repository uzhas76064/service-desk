import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';

let app: Awaited<ReturnType<typeof buildApp>>;
const headers = (id: number) => ({ cookie: 'sd_token=' + signToken({ userId: id, role: 'manager' }) });

beforeEach(async () => { app = await buildApp({ repo: 'memory' }); });
afterEach(async () => { vi.useRealTimers(); await app.close(); });

async function executorHeaders() {
  const executor = await app.appContext.executorRepo.create({ full_name: 'Тестовый исполнитель' });
  const user = (await app.appContext.userRepo.createExecutorAccount({
    login: 'test-executor', full_name: executor.full_name, password_hash: 'unused', executor_id: executor.id,
  }))!;
  return { id: executor.id, headers: headers(user.id) };
}

it('запрещает исполнителю создание через API и импорт', async () => {
  const executor = await executorHeaders();
  for (const url of ['/api/naryads', '/api/import/run']) {
    const response = await app.inject({ method: 'POST', url, headers: executor.headers, payload: { title: 'Тест' } });
    expect(response.statusCode).toBe(403);
  }
  const allowed = await app.inject({
    method: 'POST', url: '/api/naryads', headers: headers(2), payload: { title: 'Тест менеджера' },
  });
  expect(allowed.statusCode).toBe(201);
});

it('показывает в «Моих нарядах» только свои принятые и находящиеся в работе', async () => {
  const executor = await executorHeaders();
  const create = async (id: number) => (await app.inject({
    method: 'POST', url: '/api/naryads', headers: headers(2),
    payload: { title: 'Тест активности', executor_id: id, planned_date: '2021-01-01' },
  })).json();
  const change = async (order: { id: number; version: number }, status: string) => {
    const response = await app.inject({
      method: 'POST', url: `/api/naryads/${order.id}/status`, headers: headers(2),
      payload: { version: order.version, status, resolution: 'Работа выполнена' },
    });
    expect(response.statusCode).toBe(200);
    return response.json();
  };
  const accepted = await change(await create(executor.id), 'accepted');
  const working = await change(await change(await create(executor.id), 'accepted'), 'in_progress');
  await create(executor.id);
  await change(await create(1), 'accepted');
  await change(await change(await change(await create(executor.id), 'accepted'), 'in_progress'), 'done');
  const mine = await app.inject({
    url: '/api/naryads?scope=mine&executor_id=1', headers: executor.headers,
  });
  expect(mine.statusCode).toBe(200);
  expect(mine.json().data.map((row: { id: number }) => row.id).sort()).toEqual([accepted.id, working.id].sort());
  expect((await app.inject({ url: '/api/naryads?scope=mine', headers: headers(2) })).statusCode).toBe(403);
});

it('ограничивает главную периодом по плановой дате, сохраняя новые наряды без даты', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-03-31T20:59:59Z'));
  const dates = ['2026-09-30', '2026-10-01', '2027-12-31', '2028-01-01', null];
  for (const planned_date of dates) {
    const result = await app.inject({
      method: 'POST', url: '/api/naryads', headers: headers(2), payload: { title: 'Тест периода', planned_date },
    });
    expect(result.statusCode).toBe(201);
  }
  const fetchDates = async () => (await app.inject({ url: '/api/naryads?scope=current&search=Тест+периода', headers: headers(2) }))
    .json().data.map((row: { planned_date: string }) => row.planned_date);
  expect(await fetchDates()).toEqual(['2026-10-01', '2027-12-31', null]);
  vi.setSystemTime(new Date('2027-03-31T21:00:00Z'));
  expect(await fetchDates()).toEqual(['2027-12-31', null]);
});
