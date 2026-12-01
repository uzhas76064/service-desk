import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance & { appContext: any };

beforeAll(async () => {
  app = await buildApp() as any;
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('bot: executor invite flow', () => {
  it('executor repo has getByInviteToken and activate', async () => {
    const { executorRepo } = app.appContext;

    expect(await executorRepo.createInvite(1)).toBeNull();
    const invite = await executorRepo.createInvite(6);
    expect(invite.token).toHaveLength(32);

    const found = await executorRepo.getByInviteToken(invite.token);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(6);

    const activated = await executorRepo.activate(6, 999999, 'test_user', invite.token);
    expect(activated!.telegram_id).toBe(999999);
    expect(activated!.telegram_name).toBe('test_user');
    expect(activated!.status).toBe('pending');
    expect(activated!.invite_token).toBeNull();
    expect(await executorRepo.activate(6, 999998, 'other', invite.token)).toBeNull();
  });

  it('getByTelegramId finds activated executor', async () => {
    const { executorRepo } = app.appContext;
    const found = await executorRepo.getByTelegramId(999999);
    expect(found).not.toBeNull();
    expect(found!.id).toBe(6);
  });
});

describe('bot: naryad status transitions by executor', () => {
  it('executor can transition assigned → accepted → in_progress → done', async () => {
    const { naryadRepo } = app.appContext;

    const created = await naryadRepo.create({
      title: 'Bot test naryad',
      executor_id: 1,
      work_items: [],
    }, { type: 'user', id: 1 });
    expect(created.status).toBe('assigned');

    const accepted = await naryadRepo.changeStatus(created.id, 'accepted', created.version, {}, {
      type: 'executor', id: 1,
    });
    expect(accepted.status).toBe('accepted');

    const inProgress = await naryadRepo.changeStatus(accepted.id, 'in_progress', accepted.version, {}, {
      type: 'executor', id: 1,
    });
    expect(inProgress.status).toBe('in_progress');

    const done = await naryadRepo.changeStatus(inProgress.id, 'done', inProgress.version, {
      resolution: 'Всё заменено',
    }, {
      type: 'executor', id: 1,
    });
    expect(done.status).toBe('done');
    expect(done.resolution).toBe('Всё заменено');
  });

  it('executor can put naryad on hold', async () => {
    const { naryadRepo } = app.appContext;

    const created = await naryadRepo.create({
      title: 'Hold test',
      executor_id: 1,
      work_items: [],
    }, { type: 'user', id: 1 });

    expect(created.status).toBe('assigned');
    const accepted = await naryadRepo.changeStatus(created.id, 'accepted', created.version, {}, { type: 'executor', id: 1 });

    const onHold = await naryadRepo.changeStatus(accepted.id, 'on_hold', accepted.version, {
      hold_reason: 'Жду запчасти',
    }, { type: 'executor', id: 1 });
    expect(onHold.status).toBe('on_hold');
    expect(onHold.hold_reason).toBe('Жду запчасти');
  });
});

describe('bot: executor list filtering', () => {
  it('lists naryads for specific executor', async () => {
    const { naryadRepo } = app.appContext;

    const result = await naryadRepo.list({
      executor_id: 1,
      page: 1,
      per_page: 100,
    });

    expect(result.data.length).toBeGreaterThan(0);
    for (const n of result.data) {
      expect(n.executor_id).toBe(1);
    }
  });
});

describe('bot: grab from pool', () => {
  it('executor can grab unassigned naryad', async () => {
    const { naryadRepo } = app.appContext;

    const created = await naryadRepo.create({
      title: 'Pool grab test',
      work_items: [],
    }, { type: 'user', id: 1 });

    expect(created.status).toBe('new');
    expect(created.executor_id).toBeNull();

    const grabbed = await naryadRepo.grabFromPool(created.id, 2);
    expect(grabbed).not.toBeNull();
    expect(grabbed!.executor_id).toBe(2);
    expect(grabbed!.status).toBe('accepted');
  });
});
