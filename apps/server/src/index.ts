import { buildApp } from './app.js';
import { createBot } from './bot/index.js';
import { NotificationService } from './bot/notifications.js';

const port = Number(process.env.PORT) || 3000;

const app = await buildApp();
const { executorRepo, naryadRepo, workTypeRepo } = app.appContext;

const bot = createBot(executorRepo, naryadRepo, workTypeRepo);

if (bot) {
  bot.start({ onStart: () => console.log('Telegram bot started') });

  const notifications = new NotificationService(bot, naryadRepo, executorRepo);
  notifications.start();

  app.addHook('onClose', () => {
    bot.stop();
    notifications.stop();
  });
}

app.listen({ port, host: '0.0.0.0' }).then(() => {
  console.log(`Server listening on http://localhost:${port}`);
});
