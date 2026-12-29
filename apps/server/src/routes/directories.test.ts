import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';

let app: FastifyInstance;
const admin = { cookie: 'sd_token=' + signToken({ userId: 1, role: 'admin' }) };
const employee = { cookie: 'sd_token=' + signToken({ userId: 2, role: 'manager' }) };
const card = {
  name: 'Учебная организация', inn: '0000000000', contact_name: 'Учебный контакт',
  phone: '8 (999) 000-00-01', phone_extra: '+79990000002', addresses: ['Первый адрес', 'Второй адрес'],
};
beforeEach(async () => { app = await buildApp({ repo: 'memory' }); });
afterEach(async () => { await app.close(); });

it('сохраняет карточку, несколько адресов и контакты; правки справочника сохраняют снимок в наряде', async () => {
  const created = await app.inject({ method: 'POST', url: '/api/organizations', headers: admin, payload: card });
  expect(created.statusCode).toBe(201);
  const organization = created.json();
  expect(organization).toMatchObject({ ...card, phone: '+79990000001', addresses: [{ address: 'Первый адрес' }, { address: 'Второй адрес' }] });
  const order = await app.inject({ method: 'POST', url: '/api/naryads', headers: employee,
    payload: { client_id: organization.id, address: 'Первый адрес' } });
  expect(order.statusCode).toBe(201);
  expect(order.json()).toMatchObject({ org_name: card.name, contact_name: card.contact_name, phone: '+79990000001', phone_extra: card.phone_extra });
  const changed = await app.inject({ method: 'PUT', url: `/api/organizations/${organization.id}`, headers: admin,
    payload: { ...card, name: 'Новое название', addresses: ['Второй адрес', 'Новый адрес'] } });
  expect(changed.statusCode).toBe(200);
  expect(changed.json().addresses).toEqual([
    organization.addresses[1], { id: expect.any(Number), address: 'Новый адрес' },
  ]);
  const saved = await app.inject({ method: 'GET', url: `/api/naryads/${order.json().id}`, headers: employee });
  expect(saved.json()).toMatchObject({ org_name: card.name, address: 'Первый адрес', client_id: organization.id });
});

it('проверяет ИНН, телефоны, повторы адресов и права редактирования', async () => {
  for (const patch of [{ inn: '123' }, { phone: 'не телефон' }, { addresses: ['Адрес', ' адрес '] }, { name: ' ' }]) {
    expect((await app.inject({ method: 'POST', url: '/api/organizations', headers: admin, payload: { ...card, ...patch } })).statusCode).toBe(400);
  }
  const created = await app.inject({ method: 'POST', url: '/api/organizations', headers: admin, payload: card });
  expect((await app.inject({ method: 'PUT', url: `/api/organizations/${created.json().id}`, headers: employee, payload: card })).statusCode).toBe(403);
  expect((await app.inject({ method: 'PUT', url: '/api/organizations/9999', headers: admin, payload: card })).statusCode).toBe(404);
  expect((await app.inject({ method: 'GET', url: '/api/organizations' })).statusCode).toBe(401);
});

it('добавляет и переименовывает ККТ только по названию, защищает от повторов и ограничивает права', async () => {
  const created = await app.inject({ method: 'POST', url: '/api/kkts', headers: admin, payload: { name: '  Учебная ККТ  ' } });
  expect(created.statusCode).toBe(201);
  const kkt = created.json();
  expect(kkt).toEqual({ id: expect.any(Number), name: 'Учебная ККТ' });
  expect((await app.inject({ method: 'POST', url: '/api/kkts', headers: admin, payload: { name: 'учебная ккт' } })).statusCode).toBe(409);
  expect((await app.inject({ method: 'POST', url: '/api/kkts', headers: employee, payload: { name: 'Другая' } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'PUT', url: `/api/kkts/${kkt.id}`, headers: employee, payload: { name: 'Другая' } })).statusCode).toBe(403);
  expect((await app.inject({ method: 'PUT', url: '/api/kkts/9999', headers: admin, payload: { name: 'Другая' } })).statusCode).toBe(404);
  expect((await app.inject({ method: 'POST', url: '/api/kkts', headers: admin, payload: { name: ' ' } })).statusCode).toBe(400);
  const changed = await app.inject({ method: 'PUT', url: `/api/kkts/${kkt.id}`, headers: admin, payload: { name: 'Новая ККТ' } });
  expect(changed.json()).toEqual({ id: kkt.id, name: 'Новая ККТ' });
  expect((await app.inject({ method: 'GET', url: '/api/kkts', headers: employee })).json()).toEqual([changed.json()]);
  expect((await app.inject({ method: 'GET', url: '/api/kkts' })).statusCode).toBe(401);
});

it('связывает ККТ с нарядом, проверяет ссылки и сохраняет версии и журнал при смене ККТ', async () => {
  const kkt = (await app.inject({ method: 'POST', url: '/api/kkts', headers: admin, payload: { name: 'Учебная ККТ' } })).json();
  const created = await app.inject({ method: 'POST', url: '/api/naryads', headers: employee, payload: { kkt_id: kkt.id } });
  expect(created.statusCode).toBe(201);
  expect(created.json()).toMatchObject({ kkt_id: kkt.id, kkt_model: kkt.name });
  const id = created.json().id;
  for (const patch of [{ kkt_id: 9999 }, { client_id: 9999 }]) {
    expect((await app.inject({ method: 'POST', url: '/api/naryads', headers: employee, payload: patch })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: `/api/naryads/${id}`, headers: employee, payload: { version: 1, ...patch } })).statusCode).toBe(400);
  }
  await app.inject({ method: 'PUT', url: `/api/kkts/${kkt.id}`, headers: admin, payload: { name: 'Новое название ККТ' } });
  const snapshot = await app.inject({ method: 'GET', url: `/api/naryads/${id}`, headers: employee });
  expect(snapshot.json().kkt_model).toBe(kkt.name);
  const edited = await app.inject({ method: 'PUT', url: `/api/naryads/${id}`, headers: employee,
    payload: { version: 1, kkt_id: null, kkt_model: 'Ручной ввод' } });
  expect(edited.json()).toMatchObject({ kkt_id: null, kkt_model: 'Ручной ввод', version: 2 });
  expect(edited.json().events.at(-1).changes.kkt_id).toEqual({ old: kkt.id, new: null });
  expect((await app.inject({ method: 'PUT', url: `/api/naryads/${id}`, headers: employee, payload: { version: 1, kkt_id: kkt.id } })).statusCode).toBe(409);
});
