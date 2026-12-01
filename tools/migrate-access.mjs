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
// Результат: 01_executors.sql, 02_naryads.sql, 03_work_items.sql, 04_work_types_legacy.sql, review.csv
//
// Секреты в «Заметках» (ключи лицензий, пароли) маскируются, а затронутые наряды попадают в review.csv.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calendarDate, extractPhones } from '@service-desk/shared';

const [, , inDir, outDirArg] = process.argv;
if (!inDir) {
  console.error('Использование: node tools/migrate-access.mjs <папка_с_выгрузками> [папка_результата]');
  process.exit(1);
}
const outDir = outDirArg || fileURLToPath(new URL('../out/', import.meta.url));
fs.mkdirSync(outDir, { recursive: true });

const TODAY = calendarDate();

// ---------- разбор INSERT ----------
function parseInserts(text) {
  const res = [];
  const head = /INSERT\s+INTO\s+\[?([^\]\s(]+)\]?\s*\(([^)]*)\)\s*VALUES/gi;
  let m;
  while ((m = head.exec(text))) {
    const cols = m[2].split(',').map((c) => c.trim().replace(/^\[|\]$/g, ''));
    let i = head.lastIndex;
    const rows = [];
    for (;;) {
      while (/\s/.test(text[i])) i++;
      if (text[i] !== '(') break;
      i++;
      const row = [];
      for (;;) {
        while (/\s/.test(text[i])) i++;
        let val;
        if (text[i] === "'") {
          i++;
          let s = '';
          for (; i < text.length;) {
            if (text[i] === "'") {
              if (text[i + 1] === "'") { s += "'"; i += 2; continue; }
              i++;
              break;
            }
            s += text[i++];
          }
          if (i >= text.length) throw new Error('Незакрытое значение SQL в позиции ' + i);
          val = s;
        } else {
          let j = i;
          while (j < text.length && text[j] !== ',' && text[j] !== ')') j++;
          if (j === text.length) throw new Error('Незавершённая строка SQL в позиции ' + i);
          const tok = text.slice(i, j).trim();
          i = j;
          val = tok === 'NULL' ? null : tok === 'true' ? true : tok === 'false' ? false : Number(tok);
        }
        row.push(val);
        while (/\s/.test(text[i])) i++;
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ')') { i++; break; }
        throw new Error('Неожиданный символ в позиции ' + i);
      }
      rows.push(Object.fromEntries(cols.map((c, k) => [c, row[k]])));
      while (/\s/.test(text[i])) i++;
      if (text[i] === ',') { i++; continue; }
      break; // ';'
    }
    res.push({ table: m[1], cols, rows });
    head.lastIndex = i;
  }
  return res;
}

const files = fs.readdirSync(inDir).filter((f) => f.toLowerCase().endsWith('.sql'));
const orders = new Map(), items = [], kinds = new Map(), executors = new Map();
const warned = new Set();
for (const f of files) {
  const text = fs.readFileSync(path.join(inDir, f), 'utf8');
  if (!/INSERT\s+INTO/i.test(text)) continue;
  for (const { cols, rows } of parseInserts(text)) {
    const has = (c) => cols.includes(c);
    if (has('КодУслуги') && has('Место')) {
      for (const r of rows) orders.set(r['КодУслуги'], r); // дубли по коду схлопываются
    } else if (has('КодУслуги') && has('КодВидаРабот')) {
      for (const r of rows) items.push([r['КодУслуги'], r['КодВидаРабот']]);
    } else if (has('КодВидаРабот') && has('ВидРабот')) {
      for (const r of rows) kinds.set(r['КодВидаРабот'], r);
    } else if (has('КодИсполнителя') && has('ФИО')) {
      for (const r of rows) executors.set(r['КодИсполнителя'], r);
    } else if (has('Место') && !has('КодУслуги') && !warned.has(f)) {
      warned.add(f);
      console.warn(`! ${f}: наряды без КодУслуги — файл пропущен (перевыгрузите с ключами)`);
    }
  }
}
if (!orders.size) { console.error('Не найдено ни одного наряда с КодУслуги.'); process.exit(2); }

// ---------- утилиты ----------
const q = (v) => (v === null || v === undefined || v === '' ? 'NULL'
  : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '') + "'");
const squeeze = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

const phones = (raw) => extractPhones(raw == null ? null : String(raw));
const writeSql = (file, sql) => fs.writeFileSync(path.join(outDir, file), 'SET NAMES utf8mb4;\n' + sql);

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
const stat = { total: 0, done: 0, open: 0, overdue: 0, future: 0, masked: 0, noPhone: 0 };
const rows = [];
for (const [id, o] of [...orders].sort((a, b) => a[0] - b[0])) {
  const title = squeeze(o['Место']) || '(без описания)';
  const contacts = (o['Контакты'] ?? '').replace(/\r/g, '').trim() || null;
  const ph = phones(contacts);
  const { text: notes, masked } = maskNotes(o['Заметки']);
  const d = dateOf(o['Дата']);
  const t = timeOf(o['Время']);
  const done = o['Выполнено'] === true;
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
    `(${id}, ${q(title.slice(0, 500))}, ${q(contacts)}, ${q(ph[0])}, ${q(ph.slice(1).join(', ') || null)}, ${q(notes)}, ` +
    `${o['Выезд'] ? 1 : 0}, ${o['ВРасчет'] === false ? 0 : 1}, '${status}', ` +
    `${exec != null ? `(SELECT id FROM executors WHERE legacy_id = ${exec})` : 'NULL'}, ${q(d)}, ${q(t)}, 'access', ${q(doneAt)})`
  );
}
let sql2 = '-- Наряды из Access. Повторный запуск упадёт на UNIQUE(legacy_id) — это защита от дублей.\n';
const cols2 = 'legacy_id, title, contacts_raw, phone, phone_extra, description, is_onsite, in_settlement, status, executor_id, planned_date, planned_time, source, done_at';
for (let i = 0; i < rows.length; i += 50) {
  sql2 += `INSERT INTO naryads (${cols2}) VALUES\n${rows.slice(i, i + 50).join(',\n')};\n`;
}
writeSql('02_naryads.sql', sql2);

// ---------- 03 виды работ в нарядах ----------
const uniq = [...new Map(items.map((x) => [x.join(':'), x])).values()].filter(([u]) => orders.has(u));
let sql3 = '-- Виды работ в нарядах. Требует заполненного work_types.legacy_id (см. 04_work_types_legacy.sql)\n' +
  'CREATE TEMPORARY TABLE tmp_work (naryad_legacy INT, work_legacy INT);\n';
for (let i = 0; i < uniq.length; i += 100) {
  sql3 += `INSERT INTO tmp_work VALUES ${uniq.slice(i, i + 100).map(([u, w]) => `(${u}, ${w})`).join(', ')};\n`;
}
sql3 += 'INSERT INTO naryad_work_items (naryad_id, work_type_id, coefficient)\n' +
  'SELECT n.id, w.id, w.coefficient FROM tmp_work t\n' +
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
    sql4 += `UPDATE work_types SET legacy_id = ${id} WHERE name = ${q(name)};\n`;
  }
  sql4 += 'SELECT id, name FROM work_types WHERE legacy_id IS NULL; -- должно быть пусто\n';
} else {
  const used = [...new Set(uniq.map(([, w]) => w))].sort((a, b) => a - b);
  sql4 = '-- Выгрузки ВидыРабот с КодВидаРабот не было. Нужны соответствия кодов именам.\n' +
    `-- Коды, использованные в нарядах: ${used.join(', ')}\n` +
    '-- Шаблон: UPDATE work_types SET legacy_id = <код> WHERE name = \'<имя>\';\n';
}
writeSql('04_work_types_legacy.sql', sql4);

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
console.log(`Результат: ${outDir}`);
