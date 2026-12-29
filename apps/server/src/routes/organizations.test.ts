import { expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';
import { loginAsAdmin } from '../test-utils.js';

it('организация хранит несколько адресов и доступна сотруднику при создании наряда', async () => {
  const app = await buildApp({ repo: 'memory' });
  try {
    const admin = { cookie: await loginAsAdmin(app) };
    const employee = { cookie: 'sd_token=' + signToken({ userId: 2, role: 'manager' }) };
    const create = await app.inject({
      method: 'POST', url: '/api/organizations', headers: admin, payload: { name: '  Тестовая организация  ' },
    });
    expect(create.statusCode).toBe(201);
    const { id, name } = create.json();
    expect(name).toBe('Тестовая организация');
    const add = (address: string, headers = admin) => app.inject({
      method: 'POST', url: `/api/organizations/${id}/addresses`, headers, payload: { address },
    });
    const first = await add('Лесная, 1');
    const second = await add('Садовая, 2');
    expect([first.statusCode, second.statusCode]).toEqual([201, 201]);
    expect((await add(' лесная, 1 ')).statusCode).toBe(409);
    expect((await add('Чужая, 3', employee)).statusCode).toBe(403);
    expect((await app.inject({
      method: 'POST', url: '/api/organizations', headers: employee, payload: { name: 'Другая организация' },
    })).statusCode).toBe(403);
    const directory = await app.inject({ method: 'GET', url: '/api/organizations', headers: employee });
    expect(directory.json()).toEqual([{ id, name, inn: null, contact_name: null, phone: null, phone_extra: null,
      addresses: [first.json(), second.json()] }]);
    const order = await app.inject({
      method: 'POST', url: '/api/naryads', headers: employee,
      payload: { title: 'Выезд', client_id: id, org_name: name, address: second.json().address },
    });
    expect(order.statusCode).toBe(201);
    expect(order.json()).toMatchObject({ client_id: id, org_name: name, address: 'Садовая, 2' });
  } finally {
    await app.close();
  }
});
