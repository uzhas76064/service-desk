import { buildApp } from './app.js';
import { createBot } from './bot/index.js';
import { NotificationService } from './bot/notifications.js';
import { closePool, getPool } from './db.js';
import { requireCurrentSchema } from './schema-state.js';
import { createShutdown } from './shutdown.js';

const port = Number(process.env.PORT) || 3000;
const mysql = !!process.env.DB_HOST && process.env.REPO !== 'memory';
if (process.env.NODE_ENV === 'production' && !mysql) throw new Error('Для рабочего запуска настройте MySQL');
if (mysql) {
  try {
    await requireCurrentSchema(getPool());
  } catch (error) {
    await closePool();
    throw error;
  }
}

const app = await buildApp().catch(async (error) => {
  await closePool();
  throw error;
});
const { executorRepo, naryadRepo, workTypeRepo } = app.appContext;
const bot = createBot(executorRepo, naryadRepo, workTypeRepo);
const notifications = bot ? new NotificationService(bot, naryadRepo, executorRepo, mysql ? getPool() : undefined) : null;
app.addHook('onClose', async () => {
  await notifications?.stop();
});
const close = createShutdown(app, closePool, bot);

try {
  await app.listen({ port, host: '0.0.0.0' });
} catch (error) {
  await close();
  throw error;
}

console.log(`Сервер запущен на http://localhost:${port}`);
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

if (bot && notifications) {
  void bot.start({ onStart: () => notifications.start() })
    .catch((error) => console.error('Telegram-бот остановлен', error instanceof Error ? error.name : 'UNKNOWN_ERROR'));
}

function shutdown() {
  void close().catch(() => { process.exitCode = 1; });
}
