import { randomUUID, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const puppeteer = require(process.env.PUPPETEER_VERIFY || 'puppeteer-core');
const bcrypt = require('bcrypt');
const { buildApp } = await import('../apps/server/dist/app.js');
const { getPool, closePool } = await import('../apps/server/dist/db.js');
if (
  process.env.NODE_ENV === 'production' ||
  !['portal_test', 'portal_preview'].includes(process.env.DB_NAME)
) {
  throw new Error('Use an isolated portal_test or portal_preview database');
}
const pool = getPool(),
  login = 'cycle-' + randomUUID(),
  password = randomBytes(24).toString('hex');
const profile = {
  organization: 'Проверка полного цикла',
  inn: '0000000000',
  address: 'Учебный адрес',
  contact: 'Тестовый клиент',
  phone: '+79990000000',
  equipment: [{ id: 'test-kkt', model: 'Учебная касса', serial: 'CYCLE-001' }],
};
await pool.execute('INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)', [
  login,
  await bcrypt.hash(password, 4),
  JSON.stringify(profile),
]);
await mkdir('data', { recursive: true });

process.env.PORTAL_ORIGIN = '';
process.env.PORTAL_ADAPTER = 'local';
const app = await buildApp({ repo: 'mysql' });
await app.register(require('@fastify/static'), {
  root: path.resolve('apps/web/dist'),
  wildcard: false,
});
app.setNotFoundHandler((req, reply) => reply.sendFile('index.html'));
const host = await app.listen({ host: '127.0.0.1', port: 0 });
let browser, client, staff;
const errors = [];
const steps = [];
function passed(text) {
  steps.push(text);
  console.log('PASS', text);
}
async function click(page, text, scope = 'body') {
  await page.waitForFunction(
    (text, scope) =>
      [...document.querySelector(scope).querySelectorAll('a,button')].some(
        (e) => e.textContent.trim() === text && !e.disabled,
      ),
    {},
    text,
    scope,
  );
  const handle = await page.evaluateHandle(
    (text, scope) =>
      [...document.querySelector(scope).querySelectorAll('a,button')].find(
        (e) => e.textContent.trim() === text && !e.disabled,
      ),
    text,
    scope,
  );
  await handle.asElement().click();
  await handle.dispose();
}
async function visible(page, text, scope = 'body', timeout = 45000) {
  await page.bringToFront();
  await page.waitForFunction(
    (text, scope) => document.querySelector(scope)?.textContent.includes(text),
    { timeout },
    text,
    scope,
  );
}
async function transition(label, expected) {
  await staff.bringToFront();
  const response = staff.waitForResponse(
    (r) => r.url().endsWith('/status') && r.request().method() === 'POST',
  );
  await click(staff, label);
  const result = await response;
  assert.equal(result.status(), 200);
  assert.equal((await result.json()).status, expected);
}
try {
  browser = await puppeteer.launch({
    executablePath:
      process.env.PORTAL_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: [
      '--disable-background-timer-throttling',
      '--disable-background-networking',
      '--disable-sync',
      '--no-first-run',
    ],
  });
  const clientContext = await browser.createBrowserContext(),
    staffContext = await browser.createBrowserContext();
  client = await clientContext.newPage();
  staff = await staffContext.newPage();
  for (const page of [client, staff]) {
    page.setDefaultTimeout(20000);
    await page.setViewport({ width: 1365, height: 900 });
    page.on('pageerror', (e) => errors.push(e.message));
  }
  await client.goto(host + '/portal/');
  await client.waitForSelector('input[autocomplete=username]');
  await client.type('input[autocomplete=username]', login);
  await client.type('input[type=password]', password);
  await click(client, 'Войти');
  await click(client, '+ Заявка');
  await client.waitForFunction(() =>
    [...document.querySelectorAll('option')].some((o) => o.text === 'Внеплановый ремонт'),
  );
  await client.select('form .row select', 'Внеплановый ремонт');
  await client.type('.mod textarea', 'Касса не печатает чек. Проверка полного цикла.');
  await click(client, 'Сохранить черновик');
  await click(client, 'Продолжить заполнение');
  await client.reload();
  await client.waitForFunction(() =>
    document.querySelector('.mod textarea')?.value.includes('Проверка полного цикла'),
  );
  await click(client, 'Предварительный просмотр');
  await click(client, 'Отправить заявку');
  await client.waitForFunction(
    () => document.querySelector('.p-heading h1')?.textContent.startsWith('ЗК-'),
    { timeout: 45000 },
  );
  const number = await client.$eval('.p-heading h1', (e) => e.textContent);
  const ticket = number.replace('ЗК-', '');
  await visible(client, 'Зарегистрирована', '.p-heading');
  passed('Создание, черновик, восстановление, отправка и подтверждённый номер ' + number);

  await staff.goto(host + '/');
  await staff.waitForSelector('input[type=password]');
  await staff.type('input:not([type=password])', process.env.PORTAL_STAFF_LOGIN || 'admin');
  await staff.type('input[type=password]', process.env.PORTAL_STAFF_PASSWORD || 'admin123');
  await click(staff, 'Войти');
  await visible(staff, 'Наряды');
  await staff.goto(host + '/naryads/' + ticket);
  await visible(staff, 'Переписка с клиентом');
  await visible(staff, 'Касса не печатает чек');
  passed('Сотрудник получил наряд клиента');

  await staff.goto(host + '/executors');
  await click(staff, '+ Добавить');
  await staff.waitForSelector('.modal-body input');
  await staff.type('.modal-body input', 'Инженер полного цикла');
  const created = staff.waitForResponse(
    (r) => r.url().endsWith('/api/executors') && r.request().method() === 'POST',
  );
  await click(staff, 'Сохранить', '.modal-footer');
  const executor = await (await created).json();
  await staff.goto(host + '/naryads/' + ticket + '/edit');
  await staff.waitForSelector('select[name=executor_id] option[value="' + executor.id + '"]');
  await staff.select('select[name=executor_id]', String(executor.id));
  await click(staff, 'Сохранить');
  await visible(client, 'В обработке', '.p-heading');
  await visible(client, 'Инженер полного цикла', '.mod');
  passed('Назначение исполнителя отображается у клиента вместе со статусом');

  await staff.bringToFront();
  await transition('Отметить принятие', 'accepted');
  await transition('Отметить начало работы', 'in_progress');
  await visible(client, 'В обработке', '.p-heading');
  passed('Принятие и начало работ подтверждены штатными действиями сотрудника');

  await staff.bringToFront();
  await staff.type('form textarea', 'Уточните, когда касса доступна для диагностики.');
  await staff.click('input[type=checkbox]');
  await click(staff, 'Отправить');
  await visible(client, 'Требуется уточнение', '.p-heading');
  await visible(client, 'Уточните, когда касса доступна для диагностики.', '.portal-history');
  passed('Публичный вопрос сотрудника и статус уточнения видны клиенту');

  await client.type('.mod form textarea', 'Касса доступна для диагностики сегодня после 15 часов.');
  await click(client, 'Отправить');
  await visible(staff, 'Касса доступна для диагностики сегодня после 15 часов.', '.portal-history');
  await visible(client, 'В обработке', '.p-heading');
  passed('Ответ клиента виден сотруднику, уточнение снято');

  await staff.bringToFront();
  await staff.type('form textarea', 'Неисправность устранена, печать проверена.');
  await click(staff, 'Отправить');
  await click(staff, 'Отметить выполнение');
  await staff.waitForSelector('.modal-body textarea');
  await staff.type(
    '.modal-body textarea',
    'Заменён механизм печати. Касса проверена, чек печатается.',
  );
  const finished = staff.waitForResponse(
    (r) => r.url().endsWith('/status') && r.request().method() === 'POST',
  );
  await click(staff, 'Подтвердить', '.modal-footer');
  assert.equal((await finished).status(), 200);
  await visible(client, 'Выполнена', '.p-heading');
  await visible(client, 'Заменён механизм печати. Касса проверена, чек печатается.', '.mod');
  assert.equal(await client.$('.mod form'), null);
  await client.reload();
  await visible(client, 'Выполнена', '.p-heading');
  await client.screenshot({ path: 'data/portal-full-cycle-client.png', fullPage: true });
  await staff.screenshot({ path: 'data/portal-full-cycle-staff.png', fullPage: true });
  passed('Результат, завершение и история сохраняются после обновления страницы');
  assert.deepEqual(errors, []);
  await writeFile(
    'data/portal-full-cycle-result.json',
    JSON.stringify({ number, steps, errors }, null, 2),
  );
  console.log('PASS full cycle', number);
} catch (error) {
  await client
    ?.screenshot({ path: 'data/portal-full-cycle-failed-client.png', fullPage: true })
    .catch(() => {});
  await staff
    ?.screenshot({ path: 'data/portal-full-cycle-failed-staff.png', fullPage: true })
    .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await closePool();
}
