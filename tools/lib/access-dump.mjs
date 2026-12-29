import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// DBeaver INSERT values are data, never executable SQL. Errors contain positions only.
export function parseInserts(text) {
  const result = [];
  const head = /INSERT\s+INTO\s+\[?([^\]\s(]+)\]?\s*\(([^)]*)\)\s*VALUES/gi;
  let match;
  while ((match = head.exec(text))) {
    const cols = match[2].split(',').map((c) => c.trim().replace(/^\[|\]$/g, ''));
    if (new Set(cols).size !== cols.length) throw new Error('Повторяющиеся колонки SQL');
    let i = head.lastIndex;
    const rows = [];
    const space = () => { while (i < text.length && /\s/.test(text[i])) i++; };
    for (;;) {
      space();
      if (text[i++] !== '(') throw new Error(`Ожидалась строка SQL в позиции ${i - 1}`);
      const values = [];
      for (;;) {
        space();
        let value;
        if (text[i] === "'") {
          i++;
          let closed = false;
          value = '';
          while (i < text.length) {
            if (text[i] === "'") {
              if (text[i + 1] === "'") { value += "'"; i += 2; continue; }
              i++;
              closed = true;
              break;
            }
            value += text[i++];
          }
          if (!closed) throw new Error(`Незакрытое значение SQL в позиции ${i}`);
        } else {
          const start = i;
          while (i < text.length && text[i] !== ',' && text[i] !== ')') i++;
          const token = text.slice(start, i).trim();
          if (/^null$/i.test(token)) value = null;
          else if (/^(true|false)$/i.test(token)) value = token.toLowerCase() === 'true';
          else if (/^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(token) && Number.isFinite(Number(token))) value = Number(token);
          else throw new Error(`Неподдерживаемое значение SQL в позиции ${start}`);
        }
        values.push(value);
        space();
        if (text[i] === ',') { i++; continue; }
        if (text[i++] === ')') break;
        throw new Error(`Незавершённая строка SQL в позиции ${i - 1}`);
      }
      if (values.length !== cols.length) throw new Error(`Число значений не совпадает с колонками в позиции ${i}`);
      rows.push(Object.fromEntries(cols.map((c, index) => [c, values[index]])));
      space();
      if (text[i] === ',') { i++; continue; }
      if (text[i++] !== ';') throw new Error(`Ожидался конец INSERT в позиции ${i - 1}`);
      break;
    }
    result.push({ table: match[1], cols, rows });
    head.lastIndex = i;
  }
  return result;
}

export function readAccessDump(directory) {
  const orders = new Map(), kinds = new Map(), executors = new Map(), clients = new Map(), work = new Map();
  const files = [];
  const put = (map, key, row) => {
    const id = row[key];
    if (!Number.isSafeInteger(id) || id <= 0 || id > 4294967295) throw new Error('Отсутствует или некорректен первичный ключ Access');
    const previous = map.get(id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) throw new Error('Конфликт повторяющихся первичных ключей Access');
    map.set(id, row);
  };
  for (const name of fs.readdirSync(directory).filter((f) => f.toLowerCase().endsWith('.sql')).sort()) {
    const buffer = fs.readFileSync(path.join(directory, name));
    const tables = parseInserts(buffer.toString('utf8'));
    if (/INSERT\s+INTO/i.test(buffer.toString('utf8')) && !tables.length) throw new Error('Неподдерживаемый формат INSERT Access');
    files.push({ name, bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex'), rows: tables.reduce((n, t) => n + t.rows.length, 0) });
    for (const { cols, rows } of tables) {
      const has = (c) => cols.includes(c);
      let target;
      if (has('КодУслуги') && has('Место')) target = [orders, 'КодУслуги'];
      else if (has('КодУслуги') && has('КодВидаРабот')) target = [work, 'КодРаботы'];
      else if (has('КодВидаРабот') && has('ВидРабот')) target = [kinds, 'КодВидаРабот'];
      else if (has('КодИсполнителя') && has('ФИО')) target = [executors, 'КодИсполнителя'];
      else if (has('КодКлиента') && has('Название')) target = [clients, 'КодКлиента'];
      if (target) for (const row of rows) put(...target, row);
    }
  }
  if (!orders.size) throw new Error('Не найдено ни одного наряда с КодУслуги');
  const items = [...work.values()];
  const reference = (value) => {
    if (value != null && (!Number.isSafeInteger(value) || value <= 0 || value > 4294967295)) throw new Error('Некорректный внешний ключ Access');
  };
  for (const order of orders.values()) {
    reference(order.КодКлиента);
    reference(order.КодИсполнителя);
    if (order.КодКлиента != null && clients.size && !clients.has(order.КодКлиента)) throw new Error('Наряд ссылается на отсутствующего клиента Access');
  }
  for (const item of items) {
    reference(item.КодУслуги);
    reference(item.КодВидаРабот);
    if (orders.has(item.КодУслуги) && item.КодВидаРабот == null) throw new Error('Отсутствует вид работы Access');
    if (orders.has(item.КодУслуги) && kinds.size && !kinds.has(item.КодВидаРабот)) throw new Error('Работа ссылается на отсутствующий вид работ Access');
  }
  return { orders, kinds, executors, clients, items, files };
}
