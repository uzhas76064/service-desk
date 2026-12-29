import Fastify from 'fastify';
import type { Pool } from 'mysql2/promise';
import { afterEach, expect, it, vi } from 'vitest';
import { portalAuth } from './auth.js';

afterEach(() => vi.useRealTimers());

it('не запускает очистку сессий параллельно и дожидается её при закрытии сервера', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const running = new Promise<void>((resolve) => { finish = resolve; });
  const query = vi.fn(async () => { await running; return [{ affectedRows: 0 }]; });
  const app = Fastify();
  portalAuth(app, { query } as unknown as Pool);
  await app.ready();
  await vi.advanceTimersByTimeAsync(180_000);
  expect(query).toHaveBeenCalledTimes(1);
  let closed = false;
  const closing = app.close().then(() => { closed = true; });
  await vi.advanceTimersByTimeAsync(0);
  expect(closed).toBe(false);
  finish();
  await closing;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(query).toHaveBeenCalledTimes(1);
});
