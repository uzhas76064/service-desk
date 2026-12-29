// Replacement for /etc/service-desk/office-pilot.mjs, installed manually after backup.
// Keeps the existing systemd unit, listen address and pilot mode without Telegram.
import { buildApp } from '/srv/service-desk/apps/server/dist/app.js';
import { closePool, getPool } from '/srv/service-desk/apps/server/dist/db.js';
import { requireCurrentSchema } from '/srv/service-desk/apps/server/dist/schema-state.js';
import { createShutdown } from '/srv/service-desk/apps/server/dist/shutdown.js';

let app;
let close;

try {
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('INVALID_PORT');
  await requireCurrentSchema(getPool());
  app = await buildApp({ repo: 'mysql', serveWeb: true });
  close = createShutdown(app, closePool, null);
  await app.listen({ host: '172.23.0.1', port });

  const stop = () => { void close().catch(() => { process.exitCode = 1; }); };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (error) {
  try {
    if (close) await close();
    else await closePool();
  } catch {
    process.exitCode = 1;
  } finally {
    // Driver messages may contain SQL and personal data; report only the error code.
    console.error('Ошибка запуска:', typeof error?.code === 'string' ? error.code : 'STARTUP_ERROR');
    process.exitCode = 1;
  }
}
