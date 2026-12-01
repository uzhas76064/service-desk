import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { migrationsDirectory, pendingMigrations } from './schema-state.js';

async function run() {
  if (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER) {
    throw new Error('Перед миграцией задайте DB_HOST, DB_NAME и DB_USER для нужной базы');
  }
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
  });
  let applying: string | undefined;
  try {
    const [[lock]] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT GET_LOCK(CONCAT('desk.migrate.', LEFT(SHA2(DATABASE(), 256), 40)), 10) AS acquired",
    );
    if (lock.acquired !== 1) throw new Error('Уже выполняется другой запуск миграций');
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) NOT NULL PRIMARY KEY,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    const pending = await pendingMigrations(conn);
    for (const file of pending) {
      applying = file;
      console.log(`Применяется ${file}...`);
      await conn.query(readFileSync(join(migrationsDirectory, file), 'utf8'));
      await conn.execute('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
    }
    console.log(pending.length ? `Применено миграций: ${pending.length}.` : 'Новых миграций нет.');
  } catch (error) {
    if (!applying) throw error;
    throw new Error(`Сбой миграции ${applying} (${(error as { code?: string })?.code ?? 'ERROR'}). Проверьте частично применённые изменения перед повтором.`);
  } finally {
    await conn.end();
  }
}

run().catch((error) => {
  console.error('Миграция остановлена.', error.code ?? error.message);
  process.exitCode = 1;
});
