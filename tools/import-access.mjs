#!/usr/bin/env node
// Applies only a locally generated, checksummed package to an empty, migrated DB.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';

const fileNames = ['04_work_types_legacy.sql', '00_clients.sql', '01_executors.sql', '02_naryads.sql', '03_work_items.sql', '05_events.sql'];
const assert = (condition, message) => { if (!condition) throw new Error(message); };

export function readPackage(directory) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
  assert(manifest.format === 1 && JSON.stringify(manifest.sql_files.map((f) => f.name)) === JSON.stringify(fileNames), 'Неизвестный формат пакета импорта');
  const sql = manifest.sql_files.map(({ name, sha256 }) => {
    const buffer = fs.readFileSync(path.join(directory, name));
    assert(createHash('sha256').update(buffer).digest('hex') === sha256, 'Контрольная сумма SQL не совпадает; пересоздайте пакет');
    return buffer.toString('utf8');
  });
  for (const field of ['total', 'done', 'open', 'clients', 'executors', 'work_items', 'attached_work_rows', 'linked_clients']) {
    assert(Number.isSafeInteger(manifest.stats[field]) && manifest.stats[field] >= 0, 'Некорректные счётчики пакета');
  }
  assert(manifest.stats.total > 0 && manifest.work_types.length > 0, 'Пустой пакет или отсутствует справочник видов работ');
  return { manifest, sql };
}

export async function importAccess(connection, directory, expectedDatabase, apply = false) {
  const { manifest, sql } = readPackage(directory);
  assert(expectedDatabase && /^[a-zA-Z0-9_]+$/.test(expectedDatabase), 'Укажите --expect-database с точным именем новой БД');
  const [[database]] = await connection.query('SELECT DATABASE() AS name');
  assert(database.name === expectedDatabase, 'DB_NAME не совпадает с --expect-database');
  const [[lock]] = await connection.query("SELECT GET_LOCK(CONCAT('desk.access.', LEFT(SHA2(DATABASE(),256),40)), 0) AS acquired");
  assert(lock.acquired === 1, 'Уже выполняется другой импорт Access');
  let transaction = false;
  try {
    const { pendingMigrations } = await import('../apps/server/dist/schema-state.js');
    assert((await pendingMigrations(connection)).length === 0, 'Сначала примените все миграции к новой БД');
    await connection.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
    await connection.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
    await connection.beginTransaction();
    transaction = true;
    const [tables] = await connection.query("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'");
    for (const table of tables) {
      assert(/^[a-zA-Z0-9_]+$/.test(table.name) && table.engine === 'InnoDB', 'Импорт требует таблиц InnoDB');
      if (['schema_migrations', 'users', 'work_types'].includes(table.name)) continue;
      const [[count]] = await connection.query(`SELECT COUNT(*) AS n FROM \`${table.name}\``);
      assert(Number(count.n) === 0, 'Новая БД не пуста. Импорт отменён без изменений');
    }
    for (const type of manifest.work_types) {
      const [matching] = await connection.execute('SELECT id FROM work_types WHERE name=?', [type.name]);
      assert(matching.length === 1, 'Нет однозначного соответствия виду работ; импорт отменён');
    }
    if (!apply) {
      await connection.rollback();
      transaction = false;
      return { applied: false, stats: manifest.stats };
    }
    for (const statement of sql) await connection.query(statement);
    const [[counts]] = await connection.query(`SELECT
      (SELECT COUNT(*) FROM naryads) AS total,
      (SELECT COUNT(*) FROM naryads WHERE source='access' AND version=1) AS initial_versions,
      (SELECT COUNT(*) FROM naryads WHERE status='done') AS done,
      (SELECT COUNT(*) FROM naryads WHERE client_id IS NOT NULL) AS linked_clients,
      (SELECT COUNT(*) FROM clients) AS clients,
      (SELECT COUNT(*) FROM executors) AS executors,
      (SELECT COUNT(*) FROM naryad_work_items) AS work_items,
      (SELECT COALESCE(SUM(qty),0) FROM naryad_work_items) AS attached_work_rows,
      (SELECT COUNT(*) FROM naryad_events WHERE event_type='created' AND changes IS NULL) AS events`);
    for (const field of ['total', 'done', 'linked_clients', 'clients', 'executors', 'work_items', 'attached_work_rows']) {
      assert(Number(counts[field]) === manifest.stats[field], 'Счётчики импорта не совпали; транзакция отменена');
    }
    assert(Number(counts.events) === manifest.stats.total && Number(counts.initial_versions) === manifest.stats.total, 'Не сохранены журнал или начальные версии; транзакция отменена');
    await connection.commit();
    transaction = false;
    return { applied: true, stats: manifest.stats };
  } finally {
    try { if (transaction) await connection.rollback(); }
    finally {
      try { await connection.query('DROP TEMPORARY TABLE IF EXISTS tmp_work'); }
      finally { await connection.query("SELECT RELEASE_LOCK(CONCAT('desk.access.', LEFT(SHA2(DATABASE(),256),40)))"); }
    }
  }
}

async function main() {
  const [directory, ...options] = process.argv.slice(2);
  const expectedIndex = options.indexOf('--expect-database');
  assert(directory && expectedIndex >= 0 && options[expectedIndex + 1], 'Использование: node --env-file=.env tools/import-access.mjs ПАКЕТ --expect-database НОВАЯ_БД [--apply]');
  assert(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME, 'Задайте DB_HOST, DB_USER, DB_NAME в окружении новой БД');
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    charset: 'utf8mb4', multipleStatements: true,
  });
  try {
    const result = await importAccess(connection, directory, options[expectedIndex + 1], options.includes('--apply'));
    console.log(JSON.stringify(result));
  } finally { await connection.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    // mysql2 errors can carry personal data and SQL parameters: never print the object/message.
    console.error(error.sql || error.sqlMessage || error.errno ? `Импорт остановлен (${error.code ?? 'MYSQL_ERROR'}); транзакция отменена` : error.message);
    process.exitCode = 1;
  });
}
