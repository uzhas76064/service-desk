import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import mysql from 'mysql2/promise';
import { parseInserts, readAccessDump } from './lib/access-dump.mjs';
import { importAccess, readPackage } from './import-access.mjs';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-access-test-'));
const input = path.join(temporary, 'input'), output = path.join(temporary, 'output');
fs.mkdirSync(input);
const order = (title = 'Синтетический наряд') => `INSERT INTO Услуги (КодУслуги,Место,Выполнено,Дата,Время,Контакты,Заметки,Выезд,ВРасчет,КодИсполнителя,КодКлиента) VALUES (7,'${title}',false,'2097-01-02 00:00:00',NULL,NULL,'password: synthetic',true,true,3,11);`;
beforeAll(() => {
  fs.writeFileSync(path.join(input, 'orders.sql'), order());
  fs.writeFileSync(path.join(input, 'clients.sql'), "INSERT INTO Клиент (КодКлиента,Название,ИНН,ЮрАдрес,КонтактыДок) VALUES (11,'Организация теста','1234567890','Не адрес установки','Не контакт обслуживания'),(12,'Другая организация','1234567890',NULL,NULL);");
  fs.writeFileSync(path.join(input, 'work.sql'), 'INSERT INTO Работы (КодРаботы,КодУслуги,КодВидаРабот) VALUES (1,7,20),(2,7,20),(3,999,20),(4,NULL,20);');
  fs.writeFileSync(path.join(input, 'kinds.sql'), "INSERT INTO ВидыРабот (КодВидаРабот,ВидРабот,Коэффициент) VALUES (20,'Ремонт',0.75);");
  fs.writeFileSync(path.join(input, 'empty.sql'), '');
  execFileSync(process.execPath, ['tools/migrate-access.mjs', input, output], { stdio: 'pipe' });
});
afterAll(() => fs.rmSync(temporary, { recursive: true, force: true }));

it('разбирает строки, апострофы, запятые, NULL и булевы значения без выполнения SQL', () => {
  const parsed = parseInserts("INSERT INTO [Пример] ([id],[value],[flag]) VALUES (1,'текст, ''цитата''\nстрока',TRUE),(2,NULL,false);");
  expect(parsed[0].rows).toEqual([{ id: 1, value: "текст, 'цитата'\nстрока", flag: true }, { id: 2, value: null, flag: false }]);
});

it.each([
  "INSERT INTO t (a,b) VALUES (1);",
  "INSERT INTO t (a) VALUES (not_a_number);",
  "INSERT INTO t (a) VALUES ('не закрыто);",
  "INSERT INTO t (a) VALUES (1)",
])('останавливает повреждённый INSERT вместо скрытого искажения данных', (sql) => {
  expect(() => parseInserts(sql)).toThrow();
});

it('отклоняет конфликтующие первичные ключи вместо выбора последней записи', () => {
  const extra = path.join(input, 'conflict.sql');
  try {
    fs.writeFileSync(extra, order('Конфликт'));
    expect(() => readAccessDump(input)).toThrow('Конфликт повторяющихся первичных ключей');
  } finally { fs.unlinkSync(extra); }
});

it('не подставляет строковый внешний ключ из выгрузки в генерируемый SQL', () => {
  const badInput = path.join(temporary, 'bad');
  fs.mkdirSync(badInput);
  fs.writeFileSync(path.join(badInput, 'orders.sql'), "INSERT INTO Услуги (КодУслуги,Место,КодИсполнителя) VALUES (1,'Тест','unsafe-key');");
  expect(() => readAccessDump(badInput)).toThrow('Некорректный внешний ключ');
});

it('сохраняет количество работ, отдельные организации с одним ИНН и безопасный журнал', () => {
  const { manifest, sql } = readPackage(output);
  expect(manifest.stats).toMatchObject({ total: 1, clients: 2, executors: 1, work_items: 1, attached_work_rows: 2, orphan_work_rows: 2, linked_clients: 1 });
  expect(sql[0]).toContain('coefficient = 0.75');
  expect(sql[1]).toContain('legacy_id, name, name_norm, inn');
  expect(sql[1]).not.toContain('Не адрес установки');
  expect(sql[3]).not.toContain('password: synthetic');
  expect(sql[4]).toContain('(7, 20, 2)');
  expect(sql[5]).toContain("'system', 'created', status");
  expect(sql[5]).not.toContain('synthetic');
});

it('не принимает изменённый после подготовки SQL', () => {
  const file = path.join(output, '02_naryads.sql'), previous = fs.readFileSync(file);
  try {
    fs.appendFileSync(file, '\n-- changed');
    expect(() => readPackage(output)).toThrow('Контрольная сумма SQL');
  } finally { fs.writeFileSync(file, previous); }
});

describe.skipIf(process.env.ACCESS_MYSQL_TEST !== '1')('Начальный импорт на изолированной MySQL', () => {
  let connection;
  beforeAll(async () => {
    if (process.env.DB_NAME !== 'access_import_test') throw new Error('Только отдельная access_import_test');
    connection = await mysql.createConnection({
      host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
      password: process.env.DB_PASSWORD, database: process.env.DB_NAME, charset: 'utf8mb4', multipleStatements: true,
    });
  });
  afterAll(async () => {
    if (!connection) return;
    try {
      await connection.query('DELETE FROM naryads WHERE legacy_id=7');
      await connection.query('DELETE FROM clients WHERE legacy_id IN (11,12)');
      await connection.query('DELETE FROM executors WHERE legacy_id=3');
      await connection.query("UPDATE work_types SET legacy_id=NULL, coefficient=1 WHERE name='Ремонт'");
    } finally { await connection.end(); }
  });

  it('проверяет цель и оставляет пустую БД без записи в режиме проверки', async () => {
    await expect(importAccess(connection, output, 'another_db')).rejects.toThrow('DB_NAME не совпадает');
    expect(await importAccess(connection, output, 'access_import_test')).toMatchObject({ applied: false });
    const [[count]] = await connection.query('SELECT COUNT(*) AS n FROM naryads');
    expect(Number(count.n)).toBe(0);
  });

  it('полностью откатывает ошибку посередине, включая справочники и журнал', async () => {
    await connection.query("ALTER TABLE naryad_events ADD CONSTRAINT ck_access_test CHECK (actor_type <> 'system')");
    try {
      await expect(importAccess(connection, output, 'access_import_test', true)).rejects.toThrow();
      for (const table of ['clients', 'executors', 'naryads', 'naryad_work_items', 'naryad_events']) {
        const [[count]] = await connection.query(`SELECT COUNT(*) AS n FROM ${table}`);
        expect(Number(count.n)).toBe(0);
      }
      const [[type]] = await connection.query("SELECT legacy_id, coefficient FROM work_types WHERE name='Ремонт'");
      expect(type.legacy_id).toBeNull();
      expect(Number(type.coefficient)).toBe(1);
    } finally { await connection.query('ALTER TABLE naryad_events DROP CHECK ck_access_test'); }
  });

  it('создаёт связанные данные с версией 1 и журналом, запрещает повторный импорт', async () => {
    expect(await importAccess(connection, output, 'access_import_test', true)).toMatchObject({ applied: true });
    const [[order]] = await connection.query('SELECT n.version, n.status, c.legacy_id AS client_legacy, w.qty, w.coefficient FROM naryads n JOIN clients c ON c.id=n.client_id JOIN naryad_work_items w ON w.naryad_id=n.id');
    expect(order).toMatchObject({ version: 1, status: 'assigned', client_legacy: 11, qty: 2 });
    expect(Number(order.coefficient)).toBe(0.75);
    const [[event]] = await connection.query('SELECT event_type, changes, actor_type FROM naryad_events');
    expect(event).toMatchObject({ event_type: 'created', changes: null, actor_type: 'system' });
    await expect(importAccess(connection, output, 'access_import_test', true)).rejects.toThrow('БД не пуста');
    const [[count]] = await connection.query('SELECT COUNT(*) AS n FROM naryads');
    expect(Number(count.n)).toBe(1);
  });
});
