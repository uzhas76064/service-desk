import type { FastifyInstance } from 'fastify';
import type { Bot } from 'grammy';

export function createShutdown(
  app: Pick<FastifyInstance, 'close'>,
  closeDatabase: () => Promise<void>,
  bot: Pick<Bot, 'isRunning' | 'stop'> | null,
) {
  let pending: Promise<void> | undefined;
  return () => pending ??= (async () => {
    try {
      if (bot?.isRunning()) await bot.stop();
    } finally {
      try {
        await app.close();
      } finally {
        await closeDatabase();
      }
    }
  })();
}
