import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { emptyDraft } from '@service-desk/shared';
import { buildApp } from '../app.js';
import { getPool, closePool } from '../db.js';
import { MysqlNaryadRepo } from '../repos/mysql/naryad.repo.js';
import { NaryadService } from '../services/naryad.service.js';
import { DemoDesk, LocalDesk } from './adapter.js';
import { PortalWorker, applySnapshot } from './worker.js';
import { requestRow, rows, transaction, write } from './store.js';
import { signToken } from '../auth.js';

describe.skipIf(process.env.PORTAL_MYSQL_TEST !== '1')('Кабинет и Service Desk на MySQL', () => {
  let app: FastifyInstance, worker: PortalWorker, desk: LocalDesk;
  let cookie: string,
    other: string,
    fault = '',
    ticket: number,
    fileId: number,
    owner: number;
  const pool = getPool(),
    id = randomUUID(),
    path = '/api/portal/requests/' + id;
  const draft = {
    ...emptyDraft,
    type: 'Замена ФН',
    priority: 'urgent',
    equipment: 'one',
    problem: 'Требуется заменить накопитель',
  };
  const staff = 'sd_token=' + signToken({ userId: 1, role: 'admin' });
  const request = (
    method: 'GET' | 'PUT' | 'POST',
    url: string,
    payload?: object,
    identity = cookie,
  ) => app.inject({ method, url, payload, headers: { cookie: identity, 'x-portal-action': '1' } });
  async function file(url: string, identity: string, name = 'scan.pdf', body = '%PDF-1.4 test') {
    const boundary = 'portal-file-boundary';
    return app.inject({
      method: 'POST',
      url,
      headers: {
        cookie: identity,
        'x-portal-action': '1',
        'content-type': 'multipart/form-data; boundary=' + boundary,
      },
      payload:
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="' +
        name +
        '"\r\nContent-Type: application/pdf\r\n\r\n' +
        body +
        '\r\n--' +
        boundary +
        '--\r\n',
    });
  }
  async function due() {
    await write(pool, 'UPDATE portal_jobs SET due=UTC_TIMESTAMP(3) WHERE request_id=?', [id]);
    for (let i = 0; i < 100 && (await worker.step()); i++) {
      /* drain due jobs */
    }
  }
  beforeAll(async () => {
    if (process.env.DB_NAME !== 'portal_test')
      throw new Error('Укажите отдельную базу portal_test');
    process.env.PORTAL_ADAPTER = 'demo';
    process.env.PORTAL_WEBHOOK_SECRET = randomBytes(32).toString('hex');
    app = await buildApp({ repo: 'mysql', portalWorker: false });
    desk = new LocalDesk(pool, new NaryadService(new MysqlNaryadRepo(pool)));
    worker = new PortalWorker(pool, new DemoDesk(desk, () => fault));
    const password = randomBytes(24).toString('hex'),
      hash = await bcrypt.hash(password, 4);
    async function login() {
      const login = 't-' + randomUUID();
      const p = {
        organization: 'Учебный центр',
        inn: '0000000000',
        contact: 'Представитель',
        phone: '+70000000000',
        address: '',
        equipment: [{ id: 'one', model: 'Учебная', serial: 'T-1' }],
      };
      const a = await write(
        pool,
        'INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)',
        [login, hash, JSON.stringify(p)],
      );
      const res = await request('POST', '/api/portal/login', { login, password }, '');
      expect(res.statusCode).toBe(200);
      return { id: a.insertId, cookie: res.cookies[0].name + '=' + res.cookies[0].value };
    }
    const a = await login();
    owner = a.id;
    cookie = a.cookie;
    other = (await login()).cookie;
  });
  afterAll(async () => {
    await app?.close();
    await closePool();
    delete process.env.PORTAL_ADAPTER;
    delete process.env.PORTAL_WEBHOOK_SECRET;
  });
  it('сохраняет неполный черновик, проверяет кассу, описание и версию', async () => {
    expect(
      (await request('POST', '/api/portal/requests', { id, draft: emptyDraft })).statusCode,
    ).toBe(201);
    expect((await request('GET', path)).json().draft).toEqual(emptyDraft);
    expect((await request('POST', path + '/submit', { version: 1 })).statusCode).toBe(400);
    expect(
      (await request('PUT', path, { version: 1, draft: { ...draft, equipment: 'foreign' } }))
        .statusCode,
    ).toBe(400);
    expect((await request('PUT', path, { version: 1, draft })).json().version).toBe(2);
    expect((await request('PUT', path, { version: 1, draft })).statusCode).toBe(409);
  });
  it('ограничивает документы по содержимому, возвращает исходные байты, проверяет владельца', async () => {
    expect((await file(path + '/files', cookie, 'scan.pdf', 'invalid')).statusCode).toBe(400);
    const uploaded = await file(path + '/files', cookie);
    expect(uploaded.statusCode).toBe(200);
    fileId = uploaded.json().id;
    expect((await request('GET', path + '/files/' + fileId)).body).toBe('%PDF-1.4 test');
    expect((await request('GET', path + '/files/' + fileId, undefined, other)).statusCode).toBe(
      404,
    );
  });
  it('не подтверждает регистрацию при отказе и восстанавливает очередь после нового экземпляра сервера', async () => {
    expect((await request('POST', path + '/submit', { version: 2 })).statusCode).toBe(200);
    expect((await request('POST', path + '/submit', { version: 2 })).statusCode).toBe(200);
    fault = 'offline';
    await due();
    await app.close();
    app = await buildApp({ repo: 'mysql', portalWorker: false });
    const result = (await request('GET', path)).json();
    expect(result.status).toBe('pending');
    expect(result.number).toBeNull();
    expect(result.draft).toEqual(draft);
  });
  it('после потери ответа привязывает тот же наряд при повторной доставке', async () => {
    fault = 'lost-response';
    await due();
    expect((await request('GET', path)).json().number).toBeNull();
    fault = '';
    await due();
    const matches = await rows<{ id: number; priority: string; kkt_serial: string }>(
      pool,
      'SELECT id,priority,kkt_serial FROM naryads WHERE portal_key=?',
      [id],
    );
    expect(matches).toHaveLength(1);
    ticket = matches[0].id;
    expect(matches[0].kkt_serial).toBe('T-1');
    const result = (await request('GET', path)).json();
    expect(result.number).toBe('ЗК-' + ticket);
    expect(result.status).toBe('registered');
    const staffPath = '/api/portal-correspondence/' + ticket;
    expect((await request('GET', staffPath + '/files/' + fileId, undefined, staff)).body).toBe(
      '%PDF-1.4 test',
    );
  });
  it('передаёт публичный вопрос, ответ и документы в обе стороны', async () => {
    const s = '/api/portal-correspondence/' + ticket;
    expect(
      (await request('POST', s + '/messages', { text: 'Приложите отчёт', kind: 'question' }, staff))
        .statusCode,
    ).toBe(200);
    expect((await request('GET', path)).json().status).toBe('question');
    const f = await file(s + '/files', staff);
    expect(f.statusCode).toBe(200);
    expect((await request('GET', path + '/files/' + f.json().id)).statusCode).toBe(200);
    expect((await request('POST', path + '/messages', { text: 'Отчёт приложен' })).statusCode).toBe(
      200,
    );
    expect((await file(path + '/files', cookie)).statusCode).toBe(200);
    expect(
      (await request('GET', s, undefined, staff))
        .json()
        .entries.some((e: { text: string }) => e.text === 'Отчёт приложен'),
    ).toBe(true);
    const notifications = (await request('GET', '/api/portal/notifications')).json();
    expect(notifications.length).toBeGreaterThan(0);
    await request('POST', path + '/read', { through: notifications[0].id });
    expect((await request('GET', '/api/portal/notifications')).json()).toHaveLength(0);
  });
  it('синхронизирует переходы и итог, исключает внутренние заметки и причины паузы', async () => {
    const service = new NaryadService(new MysqlNaryadRepo(pool));
    const ex = await write(pool, "INSERT INTO executors(full_name,status) VALUES('Тест','active')");
    const actor = { type: 'system' as const, id: null };
    const n = await service.getById(ticket);
    const assigned = await service.update(
      ticket,
      { version: n!.version, executor_id: ex.insertId, description: 'private-note' },
      actor,
    );
    const accepted = await service.changeStatus(
      ticket,
      { version: assigned.version, status: 'accepted', comment: 'private-comment' },
      actor,
    );
    const working = await service.changeStatus(
      ticket,
      { version: accepted.version, status: 'in_progress' },
      actor,
    );
    await due();
    expect((await request('GET', path)).json().status).toBe('working');
    await service.changeStatus(
      ticket,
      { version: working.version, status: 'done', resolution: 'Накопитель заменён' },
      actor,
    );
    await due();
    const res = await request('GET', path);
    expect(res.json().result).toBe('Накопитель заменён');
    expect(res.json().completed).toBeTruthy();
    expect(res.body).not.toContain('private-');
  });
  it('упорядочивает пакет событий, игнорирует повторную доставку', async () => {
    await transaction(pool, async (db) => {
      const r = await requestRow(db, { id, owner }, true);
      const events = [
        { id: r.cursor_id + 2, status: 'done' as const, at: new Date() },
        { id: r.cursor_id + 1, status: 'in_progress' as const, at: new Date() },
      ];
      const snapshot = {
        version: r.desk_version,
        engineer: r.engineer,
        status: 'done' as const,
        result: r.result,
        completed: r.completed,
        events,
      };
      await applySnapshot(db, r, snapshot);
      const a = await rows(db, 'SELECT id FROM portal_entries WHERE request_id=?', [id]);
      await applySnapshot(db, await requestRow(db, { id, owner }), snapshot);
      expect(await rows(db, 'SELECT id FROM portal_entries WHERE request_id=?', [id])).toEqual(a);
    });
  });
  it('принимает подписанную подсказку дважды без повторной записи истории', async () => {
    const time = Math.floor(Date.now() / 1000),
      url = '/api/integration/portal/changed',
      payload = { ticket, time };
    const signature = createHmac('sha256', process.env.PORTAL_WEBHOOK_SECRET!)
      .update(time + '.' + ticket)
      .digest('hex');
    const before = (await request('GET', path)).json().entries.length;
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(401);
    for (let i = 0; i < 2; i++)
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload,
            headers: { 'x-portal-signature': signature },
          })
        ).statusCode,
      ).toBe(204);
    await due();
    expect((await request('GET', path)).json().entries.length).toBe(before);
  });
  it('игнорирует устаревший снимок, сохраняет повторное открытие и отменяет активный наряд', async () => {
    const service = new NaryadService(new MysqlNaryadRepo(pool));
    const n = (await service.getById(ticket))!;
    await service.changeStatus(
      ticket,
      { version: n.version, status: 'in_progress' },
      { type: 'user', id: 1 },
    );
    await due();
    expect((await request('GET', path)).json().status).toBe('working');
    await transaction(pool, async (db) => {
      const r = await requestRow(db, { id, owner }, true);
      await applySnapshot(db, r, {
        version: r.desk_version - 1,
        status: 'done',
        engineer: null,
        result: 'старый результат',
        completed: new Date(),
        events: [],
      });
    });
    expect((await request('GET', path)).json().status).toBe('working');
    expect((await request('POST', path + '/cancel')).statusCode).toBe(200);
    await due();
    expect((await request('GET', path)).json().status).toBe('cancelled');
    expect((await service.getById(ticket))!.status).toBe('cancelled');
  });
  it('повтор сообщения и файла не создаёт дубликаты', async () => {
    const staffPath = '/api/portal-correspondence/' + ticket;
    const operation = randomUUID(),
      payload = { operation, text: 'Результат уточнён', kind: 'staff' };
    expect((await request('POST', staffPath + '/messages', payload, staff)).statusCode).toBe(200);
    expect((await request('POST', staffPath + '/messages', payload, staff)).statusCode).toBe(200);
    const entries = (await request('GET', path)).json().entries;
    expect(entries.filter((e: { text: string }) => e.text === payload.text)).toHaveLength(1);
    expect((await file(path + '/files', cookie)).json().id).toBe(fileId);
  });
  it('останавливает повторы после восьмой ошибки и допускает восстановление', async () => {
    const callback = randomUUID();
    expect(
      (
        await request('POST', '/api/portal/requests', {
          id: callback,
          draft: emptyDraft,
          callback: true,
        })
      ).statusCode,
    ).toBe(201);
    fault = 'offline';
    await write(pool, 'UPDATE portal_jobs SET due=NULL WHERE request_id<>?', [callback]);
    await write(pool, 'UPDATE portal_jobs SET attempts=7,due=UTC_TIMESTAMP(3) WHERE request_id=?', [
      callback,
    ]);
    await worker.step();
    const [job] = await rows<{ attempts: number; due: Date | null }>(
      pool,
      'SELECT attempts,due FROM portal_jobs WHERE request_id=?',
      [callback],
    );
    expect(job.attempts).toBe(8);
    expect(job.due).toBeNull();
    expect(await worker.step()).toBe(false);
    await write(pool, 'UPDATE portal_jobs SET attempts=0,due=UTC_TIMESTAMP(3) WHERE request_id=?', [
      callback,
    ]);
    fault = '';
    await worker.step();
    expect((await request('GET', '/api/portal/requests/' + callback)).json().number).toBeTruthy();
  });
  it('ограничивает доступ по владельцу, роли и источнику запроса', async () => {
    expect((await request('GET', path, undefined, other)).statusCode).toBe(404);
    expect((await request('GET', '/api/portal/requests', undefined, other)).json()).toEqual([]);
    expect((await request('GET', '/api/naryads/' + ticket)).statusCode).toBe(401);
    expect((await request('GET', '/api/portal-correspondence/' + ticket)).statusCode).toBe(401);
    expect((await request('GET', path, undefined, staff)).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: path + '/messages',
          headers: { cookie },
          payload: { text: 'нет' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ url: path, headers: { cookie, origin: 'https://foreign.invalid' } }))
        .statusCode,
    ).toBe(403);
  });
});
