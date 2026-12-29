#!/usr/bin/env node
// Перенос нарядов из выгрузки Access (SQL-файлы DBeaver) в MySQL-схему db/schema.sql.
//
// Запуск:  node tools/migrate-access.mjs <папка_с_выгрузками> [папка_результата]
//
// Файлы в папке определяются по колонкам, а не по имени (DBeaver иногда подписывает таблицу неверно):
//   - наряды:        есть КодУслуги + Место           (обязателен)
//   - виды работ в наряде: есть КодУслуги + КодВидаРабот, нет Место
//   - справочник видов работ: есть КодВидаРабот + ВидРабот   (нужен для привязки; необязателен)
//   - исполнители:   есть КодИсполнителя + ФИО                (нужен для имён; необязателен)
// Только для новой БД: SQL + manifest.json для tools/import-access.mjs; review.csv остаётся локально.
//
// Секреты в «Заметках» (ключи лицензий, пароли) маскируются, а затронутые наряды попадают в review.csv.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readAccessDump } from './lib/access-dump.mjs';
import { calendarDate, extractPhones, isCalendarDate } from '@service-desk/shared';

const [, , inDir, outDirArg] = process.argv;
if (!inDir) {
  console.error('Использование: node tools/migrate-access.mjs <папка_с_выгрузками> [папка_результата]');
  process.exit(1);
}
const outDir = outDirArg || fileURLToPath(new URL('../out/', import.meta.url));
fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(path.join(outDir, 'manifest.json'), { force: true });

const TODAY = calendarDate();

const { orders, items, kinds, executors, clients, files: sourceFiles } = readAccessDump(inDir);

// ---------- утилиты ----------
const q = (v) => (v === null || v === undefined || v === '' ? 'NULL'
  : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '') + "'");
const squeeze = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

const phones = (raw) => extractPhones(raw == null ? null : String(raw));
const writeSql = (file, sql) => fs.writeFileSync(path.join(outDir, file), 'SET NAMES utf8mb4;\n' + sql);
const flag = (value, fallback) => {
  if (value == null && fallback !== undefined) return fallback;
  if (![true, false, 0, 1].includes(value)) throw new Error('Некорректный логический признак Access');
  return value === true || value === 1;
};

// Маскирование секретов в заметках.
function maskNotes(text) {
  if (!text) return { text, masked: false };
  let masked = false;
  const lines = text.split(/\r?\n/).map((line) => {
    if (/option\s+activation\s+key|^\s*KKT\s*:|^\s*[AB]\s*:\s*[\d-]{6,}|ключ\s+активации|парол|\bpass(word)?\b/i.test(line)) {
      masked = true;
      return '[строка со служебным ключом/паролем скрыта]';
    }
    // токены «буквы+цифры» латиницей (похоже на пароль)
    const l2 = line.replace(/\b(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{6,}\b/g, () => { masked = true; return '[скрыто]'; });
    return l2;
  });
  return { text: lines.join('\n').replace(/(\n?\[строка[^\]]*\]){2,}/g, '\n[строки со служебными ключами скрыты]').trim(), masked };
}

const timeOf = (v) => {
  if (!v) return null;
  const t = String(v).slice(11, 19);
  return t && t !== '00:00:00' ? t : null;
};
const dateOf = (v) => (v ? String(v).slice(0, 10) : null);

// ---------- 00 организации ----------
// КонтактыДок и адреса доставки документов не являются контактами/адресами установки.
let sql0 = '-- Организации Access: связь строго по КодКлиента, без объединения по ИНН\n';
for (const [id, client] of [...clients].sort((a, b) => a[0] - b[0])) {
  const name = squeeze(client['Название']);
  const inn = String(client['ИНН'] ?? '').trim() || null;
  if (!name || name.length > 255 || (inn !== null && !/^\d{10}(\d{2})?$/.test(inn))) throw new Error('Некорректное название или ИНН организации Access');
  sql0 += `INSERT INTO clients (legacy_id, name, name_norm, inn) VALUES (${id}, ${q(name)}, ${q(name.toLowerCase())}, ${q(inn)});\n`;
}
writeSql('00_clients.sql', sql0);

// ---------- 01 исполнители ----------
const execIds = new Set([...orders.values()].map((o) => o['КодИсполнителя']).filter((x) => x != null));
for (const id of executors.keys()) execIds.add(id);
let sql1 = '-- Исполнители из Access (status=disabled; привязка к живым людям — через приглашение в бота)\n';
for (const id of [...execIds].sort((a, b) => a - b)) {
  const e = executors.get(id);
  const name = e ? squeeze(e['ФИО']) || squeeze(e['ФамилияИО']) : `Исполнитель №${id} (имя уточнить)`;
  const phone = e ? phones(e['МобТелефон'])[0] : null;
  sql1 += `INSERT INTO executors (legacy_id, full_name, phone, status) VALUES (${id}, ${q(name)}, ${q(phone)}, 'disabled');\n`;
}
writeSql('01_executors.sql', sql1);

// ---------- 02 наряды ----------
const review = [['legacy_id', 'флаги', 'дата', 'выполнено', 'место']];
const stat = { total: 0, done: 0, open: 0, overdue: 0, future: 0, masked: 0, noPhone: 0, clients: clients.size, executors: execIds.size };
const rows = [];
for (const [id, o] of [...orders].sort((a, b) => a[0] - b[0])) {
  const title = squeeze(o['Место']) || '(без описания)';
  const contacts = (o['Контакты'] ?? '').replace(/\r/g, '').trim() || null;
  const ph = phones(contacts);
  const { text: notes, masked } = maskNotes(o['Заметки']);
  const d = dateOf(o['Дата']);
  const t = timeOf(o['Время']);
  if (title.length > 500 || (d && !isCalendarDate(d)) || (t && !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t))) throw new Error('Некорректная длина заголовка или дата/время наряда Access');
  const done = flag(o['Выполнено']);
  const exec = o['КодИсполнителя'];
  const status = done ? 'done' : exec != null ? 'assigned' : 'new';

  const flags = [];
  if (masked) { flags.push('секреты скрыты'); stat.masked++; }
  if (!ph.length) { flags.push('нет телефона'); stat.noPhone++; }
  if (!done && d && d < TODAY) { flags.push('открыт, дата в прошлом'); stat.overdue++; }
  if (!done && d && d > TODAY && (new Date(d) - new Date(TODAY)) / 864e5 > 30) { flags.push('напоминание на будущее'); stat.future++; }
  if (flags.length) review.push([id, flags.join('; '), d, done ? 'да' : 'нет', title.slice(0, 80)]);

  stat.total++; done ? stat.done++ : stat.open++;
  const doneAt = done && d ? `${d} ${t ?? '00:00:00'}` : null;
  rows.push(
    `(${id}, ${o['КодКлиента'] != null && clients.size ? `(SELECT id FROM clients WHERE legacy_id = ${o['КодКлиента']})` : 'NULL'}, ${q(title)}, ${q(contacts)}, ${q(ph[0])}, ${q(ph.slice(1).join(', ') || null)}, ${q(notes)}, ` +
    `${flag(o['Выезд'], false) ? 1 : 0}, ${flag(o['ВРасчет'], true) ? 1 : 0}, '${status}', ` +
    `${exec != null ? `(SELECT id FROM executors WHERE legacy_id = ${exec})` : 'NULL'}, ${q(d)}, ${q(t)}, 'access', ${q(doneAt)})`
  );
}
let sql2 = '-- Наряды из Access. Повторный запуск упадёт на UNIQUE(legacy_id) — это защита от дублей.\n';
const cols2 = 'legacy_id, client_id, title, contacts_raw, phone, phone_extra, description, is_onsite, in_settlement, status, executor_id, planned_date, planned_time, source, done_at';
for (let i = 0; i < rows.length; i += 50) {
  sql2 += `INSERT INTO naryads (${cols2}) VALUES\n${rows.slice(i, i + 50).join(',\n')};\n`;
}
writeSql('02_naryads.sql', sql2);

// ---------- 03 виды работ в нарядах ----------
const grouped = new Map();
const attached = items.filter((item) => orders.has(item['КодУслуги']));
for (const item of attached) {
  const u = item['КодУслуги'], w = item['КодВидаРабот'], key = `${u}:${w}`;
  const row = grouped.get(key) ?? [u, w, 0];
  row[2]++;
  grouped.set(key, row);
}
const uniq = [...grouped.values()];
Object.assign(stat, { work_rows: items.length, attached_work_rows: attached.length, work_items: uniq.length, orphan_work_rows: items.length - attached.length, linked_clients: [...orders.values()].filter((o) => clients.has(o['КодКлиента'])).length });
let sql3 = '-- Виды работ в нарядах. Требует заполненного work_types.legacy_id (см. 04_work_types_legacy.sql)\n' +
  'CREATE TEMPORARY TABLE tmp_work (naryad_legacy INT, work_legacy INT, qty INT);\n';
for (let i = 0; i < uniq.length; i += 100) {
  sql3 += `INSERT INTO tmp_work VALUES ${uniq.slice(i, i + 100).map(([u, w, qty]) => `(${u}, ${w}, ${qty})`).join(', ')};\n`;
}
sql3 += 'INSERT INTO naryad_work_items (naryad_id, work_type_id, qty, coefficient)\n' +
  'SELECT n.id, w.id, t.qty, w.coefficient FROM tmp_work t\n' +
  'JOIN naryads n ON n.legacy_id = t.naryad_legacy\nJOIN work_types w ON w.legacy_id = t.work_legacy;\n' +
  '-- Проверка: коды видов работ без соответствия (должно быть пусто)\n' +
  'SELECT DISTINCT t.work_legacy FROM tmp_work t LEFT JOIN work_types w ON w.legacy_id = t.work_legacy WHERE w.id IS NULL;\n';
writeSql('03_work_items.sql', sql3);

// ---------- 04 привязка видов работ ----------
let sql4;
if (kinds.size) {
  sql4 = '-- Привязка кодов видов работ Access к справочнику work_types по имени\n';
  for (const [id, k] of [...kinds].sort((a, b) => a[0] - b[0])) {
    const name = squeeze(k['ВидРабот']).replace(/^(.+?) \1$/, '$1'); // «Прошивка Прошивка» → «Прошивка»
    const coefficient = Number(k['Коэффициент']);
    if (!Number.isFinite(coefficient) || coefficient < 0 || coefficient > 999.99) throw new Error('Некорректный коэффициент вида работ Access');
    sql4 += `UPDATE work_types SET legacy_id = ${id}, coefficient = ${coefficient} WHERE name = ${q(name)};\n`;
  }
  sql4 += 'SELECT id, name FROM work_types WHERE legacy_id IS NULL; -- должно быть пусто\n';
} else {
  const used = [...new Set(uniq.map(([, w]) => w))].sort((a, b) => a - b);
  sql4 = '-- Выгрузки ВидыРабот с КодВидаРабот не было. Нужны соответствия кодов именам.\n' +
    `-- Коды, использованные в нарядах: ${used.join(', ')}\n` +
    '-- Шаблон: UPDATE work_types SET legacy_id = <код> WHERE name = \'<имя>\';\n';
}
writeSql('04_work_types_legacy.sql', sql4);

// Initial version 1 and a non-sensitive creation event commit with the imported order.
writeSql('05_events.sql', "INSERT INTO naryad_events (naryad_id, actor_type, event_type, to_status) SELECT id, 'system', 'created', status FROM naryads WHERE source = 'access';\n");
const sqlFiles = ['04_work_types_legacy.sql', '00_clients.sql', '01_executors.sql', '02_naryads.sql', '03_work_items.sql', '05_events.sql'];
const manifest = {
  format: 1, generated_at: new Date().toISOString(), source_files: sourceFiles, stats: stat,
  work_types: [...kinds].map(([legacy_id, k]) => ({ legacy_id, name: squeeze(k['ВидРабот']).replace(/^(.+?) \1$/, '$1') })),
  sql_files: sqlFiles.map((name) => ({ name, sha256: createHash('sha256').update(fs.readFileSync(path.join(outDir, name))).digest('hex') })),
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// ---------- review ----------
const csv = review.map((row) => row.map((cell) => {
  const text = String(cell ?? '');
  const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  return `"${safe.replace(/"/g, '""')}"`;
}).join(',')).join('\n');
fs.writeFileSync(path.join(outDir, 'review.csv'), '﻿' + csv + '\n');

console.log(`Наряды: ${stat.total} (выполнено ${stat.done}, открыто ${stat.open})`);
console.log(`  открытых с датой в прошлом: ${stat.overdue}; напоминаний на будущее (>30 дней): ${stat.future}`);
console.log(`  скрыты секреты в: ${stat.masked}; без телефона: ${stat.noPhone}`);
console.log(`Исполнителей: ${execIds.size} (имена из выгрузки: ${executors.size ? 'да' : 'нет, подставлены заглушки'})`);
console.log(`Связей наряд–вид работ: ${uniq.length} (справочник видов работ с кодами: ${kinds.size ? 'есть' : 'НЕТ'})`);
console.log(`Организаций: ${clients.size}; исходных работ в перенесённых нарядах: ${attached.length}; работ без наряда в выгрузке: ${stat.orphan_work_rows}`);
console.log(`Результат: ${outDir}`);
