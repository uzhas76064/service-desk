import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Connection, Pool, RowDataPacket } from 'mysql2/promise';

export const migrationsDirectory = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));

export async function pendingMigrations(db: Connection | Pool) {
  let applied = new Set<string>();
  try {
    const [rows] = await db.query<RowDataPacket[]>('SELECT version FROM schema_migrations');
    applied = new Set(rows.map((row) => row.version));
  } catch (error) {
    if ((error as { code?: string })?.code !== 'ER_NO_SUCH_TABLE') throw error;
  }
  return readdirSync(migrationsDirectory).filter((file) => /^\d+_.*\.sql$/.test(file) && !applied.has(file)).sort();
}

export async function requireCurrentSchema(db: Pool) {
  const pending = await pendingMigrations(db);
  if (pending.length) {
    throw new Error(`Нужны миграции БД: ${pending.join(', ')}. Сделайте резервную копию и выполните npm run migrate.`);
  }
}
