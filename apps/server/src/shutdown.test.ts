import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { createShutdown } from './shutdown.js';

it('дожидается onClose фоновых задач перед закрытием БД и объединяет повторные сигналы', async () => {
  const app = Fastify();
  const order: string[] = [];
  let finish!: () => void;
  const active = new Promise<void>((resolve) => { finish = resolve; });
  app.addHook('onClose', async () => { order.push('worker'); await active; });
  await app.ready();
  const closeDatabase = vi.fn(async () => { order.push('database'); });
  const close = createShutdown(app, closeDatabase, null);
  const first = close();
  expect(close()).toBe(first);
  await vi.waitFor(() => expect(order).toEqual(['worker']));
  expect(closeDatabase).not.toHaveBeenCalled();
  finish();
  await first;
  expect(order).toEqual(['worker', 'database']);
  expect(closeDatabase).toHaveBeenCalledTimes(1);
});

it('закрывает сервер и БД даже при ошибке остановки бота', async () => {
  const app = Fastify();
  const stopped = vi.fn();
  app.addHook('onClose', async () => { stopped(); });
  await app.ready();
  const failure = new Error('Synthetic bot stop failure');
  const database = vi.fn().mockResolvedValue(undefined);
  const close = createShutdown(app, database, { isRunning: () => true, stop: async () => { throw failure; } });
  await expect(close()).rejects.toBe(failure);
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(database).toHaveBeenCalledTimes(1);
});

it('закрывает БД даже при ошибке фоновой задачи в onClose', async () => {
  const app = Fastify();
  const failure = new Error('Synthetic worker stop failure');
  app.addHook('onClose', async () => { throw failure; });
  await app.ready();
  const database = vi.fn().mockResolvedValue(undefined);
  await expect(createShutdown(app, database, null)()).rejects.toBe(failure);
  expect(database).toHaveBeenCalledTimes(1);
});
