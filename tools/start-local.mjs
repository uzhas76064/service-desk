import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);

const testDatabase = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '3307',
  DB_NAME: 'servicedesk_test',
  DB_USER: 'servicedesk_test',
  DB_PASSWORD: 'local-test-only',
};

function run(command, args, message, shell = false) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell });
  if (result.status !== 0) throw new Error(message);
}

async function chooseMode() {
  const menu = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await menu.question('1. Тестовая база\n2. Рабочая база\nEnter — выход\nВыбор: ')).trim();
    if (!answer) return;
    if (answer === '1' || answer === '2') return answer;
    throw new Error('Выберите 1 или 2.');
  } finally {
    menu.close();
  }
}

async function main() {
  const choice = await chooseMode();
  if (!choice) return;

  const test = choice === '1';
  const settings = test
    ? { ...testDatabase, PORTAL_ADAPTER: 'local', UPLOADS_DIR: './uploads/local-test' }
    : readWorkSettings();
  if (['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].some((key) => !settings[key])) {
    throw new Error('Укажите DB_HOST, DB_PORT, DB_NAME, DB_USER и DB_PASSWORD в рабочем .env.');
  }
  if (!existsSync('node_modules/.bin/tsc')) {
    run('npm ci', [], 'Не удалось установить зависимости. Проверьте Node.js и интернет.', true);
  }
  run('npm run build', [], 'Сборка не удалась. Проверьте вывод выше.', true);

  const port = test ? 3010 : 3011;
  const origin = test ? 'http://127.0.0.1:3010' : 'http://localhost:3011';
  Object.assign(process.env, settings, {
    NODE_ENV: 'development',
    REPO: 'mysql',
    PORTAL_ADAPTER: settings.PORTAL_ADAPTER || '',
    PORTAL_ORIGIN: origin,
    PORTAL_DEMO_FAULT: '',
    JWT_SECRET: randomBytes(32).toString('hex'),
    BOT_TOKEN: '',
  });

  if (test) {
    run('docker', ['compose', '-f', 'docker-compose.test.yml', 'up', '-d', '--wait'], 'Не удалось запустить тестовую MySQL. Проверьте, что Docker Desktop запущен и порт 3307 свободен.');
    run(process.execPath, ['apps/server/dist/migrate.js'], 'Не удалось применить миграции к тестовой базе.');
  }

  const { getPool, closePool } = await import('../apps/server/dist/db.js');
  try {
    const { requireCurrentSchema } = await import('../apps/server/dist/schema-state.js');
    await requireCurrentSchema(getPool());
    const { buildApp } = await import('../apps/server/dist/app.js');
    const { createShutdown } = await import('../apps/server/dist/shutdown.js');
    const app = await buildApp({ serveWeb: true });
    const close = createShutdown(app, closePool, null);
    try {
      await app.listen({ host: '127.0.0.1', port });
    } catch (error) {
      await close();
      throw error;
    }
    const shutdown = () => { void close().catch(() => { process.exitCode = 1; }); };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    console.log(`\n${test ? 'ТЕСТОВАЯ' : 'РАБОЧАЯ'} БАЗА: ${settings.DB_NAME} (${settings.DB_HOST}:${settings.DB_PORT})`);
    console.log(`Панель: ${origin}/\nЧтобы сменить базу, нажмите Ctrl+C и запустите меню снова.`);
  } catch (error) {
    await closePool();
    throw error;
  }
}

function readWorkSettings() {
  if (!existsSync('.env')) throw new Error('Рабочий .env отсутствует. Создайте его по образцу .env.example.');
  const settings = parseEnv(readFileSync('.env', 'utf8'));
  if (settings.DB_NAME === testDatabase.DB_NAME) {
    throw new Error('В рабочем .env указана тестовая база. Выберите пункт 1.');
  }
  return settings;
}

main().catch((error) => {
  console.error(error.code
      ? `Не удалось запустить приложение (${error.code}). Проверьте настройки базы и доступность порта.`
      : error.message);
  process.exitCode = 1;
});
