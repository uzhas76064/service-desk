import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buildApp } from '../apps/server/dist/app.js';
import { signToken } from '../apps/server/dist/auth.js';

if (process.env.NODE_ENV === 'production' || process.env.PORTAL_ADAPTER) {
  throw new Error('Проверка требует отдельного процесса разработки без PORTAL_ADAPTER');
}
const cache = path.resolve('node_modules/.cache/performance-audit');
mkdirSync(cache, { recursive: true });
const profile = mkdtempSync(path.join(cache, 'edge-'));
const app = await buildApp({ repo: 'memory', serveWeb: true, pushWorker: false, portalWorker: false });
const host = await app.listen({ host: '127.0.0.1', port: 0 });
let browser, socket, sequence = 0, phase = 'startup';
const pending = new Map(), requests = [], errors = [];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function send(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP_TIMEOUT')); }, 15000);
    pending.set(id, { method, resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(`BROWSER_EVALUATION_FAILED:${phase}:${result.exceptionDetails.exception?.className ?? 'UNKNOWN'}`);
  return result.result.value;
}
async function waitFor(expression) {
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await pause(50);
  }
  throw new Error('UI_TIMEOUT');
}
async function navigate(route, heading) {
  phase = route;
  await evaluate(`document.querySelector('a[href="${route}"]').click()`);
  await waitFor(`Array.from(document.querySelectorAll('h1,h2')).some(e => e.textContent === ${JSON.stringify(heading)})`);
  assert(await evaluate("!!document.querySelector('.topbar') && !!document.querySelector('.nav')"));
}
try {
  browser = spawn(process.env.PERFORMANCE_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-sync', 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', () => errors.push('BROWSER_START_FAILED'));
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !existsSync(portFile); i++) await pause(100);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  socket.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(new Error('CDP_CLOSED'));
    pending.clear();
  });
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    if (data.id) {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) request?.reject(new Error(`CDP_ERROR:${phase}:${request.method}:${data.error.message}`));
      else request?.resolve(data.result);
    } else if (data.method === 'Network.requestWillBeSent') requests.push({ url: data.params.request.url, type: data.params.type });
    else if (data.method === 'Runtime.exceptionThrown') errors.push('PAGE_ERROR');
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCookie', { name: 'sd_token', value: signToken({ userId: 1, role: 'admin' }), url: host, httpOnly: true });
  await send('Page.navigate', { url: host + '/naryads' });
  phase = 'initial_list';
  await waitFor("!!document.querySelector('.naryad-order-row')");
  const initialScripts = requests.filter((r) => r.type === 'Script').map((r) => new URL(r.url).pathname);
  assert(!initialScripts.some((s) => /NaryadForm|NaryadDetail|OrganizationList|KktList|ImportPage|types-/.test(s)));
  assert(!requests.some((r) => r.url.includes('scope=archive')));
  await navigate('/organizations', 'Организации');
  await navigate('/kkts', 'ККТ');
  await navigate('/import', 'Импорт');
  await navigate('/naryads', 'Все наряды');
  await evaluate("Array.from(document.querySelectorAll('button')).find(e => e.textContent.includes('Новый наряд')).click()");
  phase = 'save_order';
  await waitFor("!!document.querySelector('input[name=title]')");
  await evaluate(`(() => {
    const field = document.querySelector('input[name=title]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Синтетический UX-тест');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('button[type=submit]').click();
  })()`);
  await waitFor("location.pathname.startsWith('/naryads/') && Number.isInteger(Number(location.pathname.split('/').at(-1))) && !!document.querySelector('.naryad-detail-grid')");
  assert(await evaluate("document.querySelector('.naryad-detail-grid').textContent.includes('Синтетический UX-тест')"));
  await navigate('/archive', 'Архив нарядов');
  await waitFor("document.querySelector('.naryad-order-row') || document.querySelector('.empty')");
  const archiveCalls = requests.filter((r) => r.url.includes('scope=archive')).length;
  assert.equal(archiveCalls, 1);
  await navigate('/naryads', 'Все наряды');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'));
  await evaluate("Array.from(document.querySelectorAll('button')).find(e => e.textContent === 'Выход').click()");
  await waitFor("!!document.querySelector('input[type=password]')");
  assert.equal(errors.length, 0);
  console.log(JSON.stringify({ browser: 'headless Edge', initial_script_requests: initialScripts.length,
    lazy_routes: 'organizations, kkts, import, new order, detail', order_saved: true,
    archive_before_open: 0, archive_after_open: archiveCalls, mobile_width: 390, logout: true, page_errors: errors.length }));
} catch (error) {
  console.error('Проверка браузера не пройдена', error.code ?? error.message);
  process.exitCode = 1;
} finally {
  if (socket?.readyState === WebSocket.OPEN) await send('Browser.close').catch(() => {});
  socket?.close();
  if (browser && browser.exitCode === null) {
    await Promise.race([once(browser, 'exit'), pause(5000)]);
    if (browser.exitCode === null) browser.kill();
  }
  await app.close();
  if (path.dirname(profile) !== cache || !path.basename(profile).startsWith('edge-')) throw new Error('UNSAFE_PROFILE_PATH');
  await pause(1000);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    console.warn('Временный профиль требует очистки:', path.basename(profile));
  }
}
