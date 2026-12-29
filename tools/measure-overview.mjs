import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const revision = process.argv[2];
if (!revision || !/^[0-9a-f]{7,40}$/.test(revision)) throw new Error('Укажите исходный хеш коммита');
const path = 'apps/web/src/portal/Overview.tsx';
const sources = {
  before: execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' }),
  after: readFileSync(path, 'utf8'),
};
const functions = Object.fromEntries(Object.entries(sources).map(([label, source]) => {
  const start = source.indexOf('  const active =', source.indexOf('function Overview('));
  const end = source.indexOf('  return (', start);
  if (start < 0 || end < 0) throw new Error('Не найдена обработка списка');
  return [label, new Function('items', 'search', 'tab', 'filter', 'order', 'closed', source.slice(start, end) + '\nreturn filtered.map(r => r.id);')];
}));
for (const count of [2000, 10000]) {
  const items = Array.from({ length: count }, (_, id) => ({ id, number: `TEST-${id}`,
    status: id % 5 ? 'working' : 'done', type: 'Синтетический', problem: 'Синтетическая нагрузка',
    created: '2026-01-01T00:00:00Z', updated: '2026-01-01T00:00:00Z' }));
  const samples = { before: [], after: [] };
  let expected;
  for (let round = 0; round < 14; round++) {
    for (const label of round % 2 ? ['after', 'before'] : ['before', 'after']) {
      const start = performance.now();
      const ids = functions[label](items, 'СИНТЕТИ', 'active', 'all', 'new', (s) => s === 'done' || s === 'cancelled');
      const elapsed = performance.now() - start;
      const actual = ids.join(',');
      expected ??= actual;
      if (actual !== expected) throw new Error('Результаты фильтрации различаются');
      if (round >= 2) samples[label].push(elapsed);
    }
  }
  const medians = Object.fromEntries(Object.entries(samples).map(([label, times]) => {
    times.sort((a, b) => a - b);
    return [`${label}_median_ms`, Number(((times[5] + times[6]) / 2).toFixed(3))];
  }));
  console.log(JSON.stringify({ items: count, samples_per_version: 12, same_results: true, ...medians }));
}
