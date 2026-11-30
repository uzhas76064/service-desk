import { randomUUID, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const puppeteer = require(process.env.PUPPETEER_VERIFY || 'puppeteer-core');
const { buildApp } = await import('../apps/server/dist/app.js');
const { getPool, closePool } = await import('../apps/server/dist/db.js');
const bcrypt = require('bcrypt');
const profile = {
  organization: 'Учебный центр',
  inn: '0000000000',
  address: 'Учебный адрес',
  contact: 'Представитель',
  phone: '+70000000000',
  equipment: [{ id: 'one', model: 'Учебная касса', serial: 'T-01' }],
};
if (process.env.NODE_ENV === 'production') throw Error('Use a development test environment');
if (process.env.DB_NAME !== 'portal_test') throw Error('Expected portal_test');
const login = randomUUID(),
  password = randomBytes(20).toString('hex');
const pool = getPool();
await pool.query('INSERT INTO portal_accounts(login,password_hash,profile) VALUES(?,?,?)', [
  login,
  await bcrypt.hash(password, 4),
  JSON.stringify(profile),
]);
// The test server uses a random local port instead of the configured dev origin.
process.env.PORTAL_ORIGIN = '';
const app = await buildApp({ repo: 'mysql' });
await app.register(require('@fastify/static'), {
  root: path.resolve('apps/web/dist'),
  wildcard: false,
});
app.setNotFoundHandler((req, reply) => reply.sendFile('index.html'));
const host = await app.listen({ host: '127.0.0.1', port: 0 });
let browser;
try {
  browser = await puppeteer.launch({
    executablePath:
      process.env.PORTAL_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--no-first-run'],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on('response', (r) => {
    if (r.url().includes('/api/')) console.log('API', r.status(), new URL(r.url()).pathname);
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  async function button(label) {
    console.log('UI', label);
    await page.waitForFunction(
      (t) =>
        [...document.querySelectorAll('a,button')].some(
          (b) => b.textContent.trim() === t && !b.disabled,
        ),
      {},
      label,
    );
    await page.evaluate(
      (t) =>
        [...document.querySelectorAll('a,button')]
          .find((b) => b.textContent.trim() === t && !b.disabled)
          .click(),
      label,
    );
  }
  await page.goto(host + '/portal/');
  await page.waitForSelector('input[autocomplete=username]');
  await page.type('input[autocomplete=username]', login);
  await page.type('input[type=password]', password);
  await button('Войти');
  await button('+ Заявка');
  await page.waitForSelector('option[value="one"]');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('option')].some((o) => o.text === 'Замена ФН'),
  );
  await page.setViewport({ width: 1365, height: 900 });
  await page.screenshot({ path: 'data/portal-form.png', fullPage: true });
  await page.select('form .row select', 'Замена ФН');
  await page.type('textarea', 'Требуется заменить накопитель.');
  await button('Сохранить черновик');
  await button('Продолжить заполнение');
  await page.waitForFunction(
    () => document.querySelector('textarea')?.value === 'Требуется заменить накопитель.',
  );
  await page.reload();
  await button('Предварительный просмотр');
  await button('Отправить заявку');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent?.startsWith('ЗК-'), {
    timeout: 25000,
  });
  await page.type('textarea', 'Проверьте документ.');
  await button('Отправить');
  await page.waitForFunction(() =>
    document.querySelector('.portal-history')?.textContent.includes('Проверьте документ.'),
  );
  await page.setViewport({ width: 390, height: 844 });
  await button('Мои заявки');
  await page.waitForSelector('.request-row');
  await page.screenshot({ path: 'data/portal-mobile.png', fullPage: true });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw Error('Horizontal overflow');
  await button('Профиль');
  await page.waitForFunction(() => document.body.textContent.includes('T-01'));
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), button('Выйти')]);
  await page.waitForSelector('input[type=password]');
  if (errors.length) throw Error(errors.join(', '));
  console.log(
    'PASS browser: login, draft, reload, preview, confirmed registration, message, mobile list, profile, logout',
  );
} finally {
  await browser?.close();
  await app.close();
  await closePool();
}
