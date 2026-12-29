import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { RowDataPacket } from 'mysql2/promise';
import { createOrganizationSchema, type Kkt, type NaryadDetail, type Organization } from '@service-desk/shared';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';
import { closePool, getPool } from '../db.js';
import { MysqlOrganizationRepo } from '../repos/organization.repo.js';
import { MysqlNaryadRepo } from '../repos/mysql/naryad.repo.js';
import { requireCurrentSchema } from '../schema-state.js';

describe.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('Организации и ККТ на отдельной MySQL', () => {
  let app: FastifyInstance;
  const pool = getPool();
  const admin = { cookie: 'sd_token=' + signToken({ userId: 1, role: 'admin' }) };
  const unique = () => 'Учебная ' + randomUUID();
  const card = () => ({ name: unique(), inn: '0000000000', contact_name: 'Учебный контакт',
    phone: '8 (999) 000-00-01', phone_extra: '+79990000002', addresses: ['Учебная улица, 1', 'Учебная улица, 2'] });
  const request = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    app.inject({ method, url, payload, headers: admin });
  async function createKkt() {
    const response = await request('POST', '/api/kkts', { name: unique() });
    expect(response.statusCode).toBe(201);
    return response.json<Kkt>();
  }

  beforeAll(async () => {
    if (process.env.DB_NAME !== 'portal_test') throw new Error('Укажите отдельную базу portal_test');
    await requireCurrentSchema(pool);
    app = await buildApp({ repo: 'mysql', portalWorker: false, pushWorker: false });
  });
  afterAll(async () => { await app?.close(); await closePool(); });

  it('сохраняет карточку, адреса, контакты и связи после перезапуска; справочник не меняет снимки наряда', async () => {
    const input = card();
    const created = await request('POST', '/api/organizations', input);
    expect(created.statusCode).toBe(201);
    const organization = created.json<Organization>();
    const kkt = await createKkt();
    const createdOrder = await request('POST', '/api/naryads', {
      client_id: organization.id, kkt_id: kkt.id, address: input.addresses[0],
    });
    expect(createdOrder.statusCode).toBe(201);
    const order = createdOrder.json<NaryadDetail>();
    expect(order).toMatchObject({ client_id: organization.id, kkt_id: kkt.id, org_name: input.name,
      kkt_model: kkt.name, address: input.addresses[0], contact_name: input.contact_name,
      phone: '+79990000001', phone_extra: input.phone_extra });

    const updated = await request('PUT', `/api/organizations/${organization.id}`, {
      ...input, name: unique(), addresses: [input.addresses[1], 'Учебная улица, 3'],
    });
    expect(updated.statusCode).toBe(200);
    const edited = updated.json<Organization>();
    expect(edited.addresses[0]).toEqual(organization.addresses[1]);
    expect((await request('PUT', `/api/kkts/${kkt.id}`, { name: unique() })).statusCode).toBe(200);

    await app.close();
    await closePool();
    app = await buildApp({ repo: 'mysql', portalWorker: false, pushWorker: false });
    const organizations = (await request('GET', '/api/organizations')).json<Organization[]>();
    expect(organizations.find((entry) => entry.id === organization.id)).toEqual(edited);
    expect((await request('GET', `/api/naryads/${order.id}`)).json()).toMatchObject(order);
  });

  it('откатывает всю карточку при ошибке адресов и позволяет удалить все адреса', async () => {
    const currentPool = getPool();
    const repo = new MysqlOrganizationRepo(currentPool);
    const input = createOrganizationSchema.parse(card());
    await expect(repo.create({ ...input, addresses: ['Повтор', 'Повтор'] }))
      .rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    const [partial] = await currentPool.execute<RowDataPacket[]>('SELECT id FROM clients WHERE name=?', [input.name]);
    expect(partial).toEqual([]);
    const organization = await repo.create(input);
    await expect(repo.update(organization.id, { ...input, name: unique(), addresses: ['Новый повтор', 'Новый повтор'] }))
      .rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    expect(await repo.getById(organization.id)).toEqual(organization);
    expect(await repo.update(organization.id, { ...input, addresses: [] })).toMatchObject({ addresses: [] });
    expect((await repo.getById(organization.id))?.addresses).toEqual([]);
  });

  it('сохраняет версию и журнал при смене ККТ и откатывает несуществующую связь', async () => {
    const first = await createKkt();
    const second = await createKkt();
    const created = await request('POST', '/api/naryads', { kkt_id: first.id });
    expect(created.statusCode).toBe(201);
    const order = created.json<NaryadDetail>();
    const changed = await request('PUT', `/api/naryads/${order.id}`, { version: order.version, kkt_id: second.id });
    expect(changed.statusCode).toBe(200);
    const saved = changed.json<NaryadDetail>();
    expect(saved).toMatchObject({ version: order.version + 1, kkt_id: second.id, kkt_model: second.name });
    expect(saved.events.at(-1)?.changes?.kkt_id).toEqual({ old: first.id, new: second.id });
    expect((await request('PUT', `/api/naryads/${order.id}`, { version: order.version, kkt_id: first.id })).statusCode).toBe(409);
    expect((await request('PUT', `/api/naryads/${order.id}`, { version: saved.version, kkt_id: 4294967295 })).statusCode).toBe(400);
    const repo = new MysqlNaryadRepo(getPool());
    await expect(repo.update(saved.id, { version: saved.version, title: 'Не должно сохраниться', kkt_id: 4294967295 },
      { type: 'user', id: 1 })).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
    expect((await request('GET', `/api/naryads/${order.id}`)).json()).toMatchObject(saved);
  });

  it('отклоняет повторное название ККТ и успешно сохраняет название без изменений', async () => {
    const first = await createKkt();
    const second = await createKkt();
    expect((await request('POST', '/api/kkts', { name: first.name.toUpperCase() })).statusCode).toBe(409);
    expect((await request('PUT', `/api/kkts/${second.id}`, { name: first.name })).statusCode).toBe(409);
    const unchanged = await request('PUT', `/api/kkts/${second.id}`, { name: second.name });
    expect(unchanged.statusCode).toBe(200);
    expect(unchanged.json()).toEqual(second);
  });
});
