import mysql from 'mysql2/promise';
import { performance } from 'node:perf_hooks';
import { MysqlNaryadRepo } from '../apps/server/dist/repos/mysql/naryad.repo.js';
import { createNaryadSchema } from '../packages/shared/dist/index.js';

if (process.env.DB_NAME !== 'portal_test' || process.env.PERFORMANCE_MYSQL_TEST !== '1') {
  throw new Error('Разрешена только отдельная portal_test с PERFORMANCE_MYSQL_TEST=1');
}
const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, connectionLimit: 1, dateStrings: ['DATE'],
});
const repo = new MysqlNaryadRepo(pool);
const actor = { type: 'user', id: 1 };
async function counters() {
  const [rows] = await pool.query("SHOW SESSION STATUS WHERE Variable_name IN ('Com_select','Com_insert')");
  return Object.fromEntries(rows.map((r) => [r.Variable_name, Number(r.Value)]));
}
try {
  for (const count of [0, 1, 12]) {
    const samples = [];
    let queries;
    for (let i = 0; i < 7; i++) {
      const data = createNaryadSchema.parse({
        title: 'Синтетическое измерение',
        work_items: Array.from({ length: count }, (_, j) => ({ work_type_id: j % 2 + 1, qty: j + 1 })),
      });
      const before = await counters();
      const start = performance.now();
      await repo.create(data, actor);
      const elapsed = performance.now() - start;
      const after = await counters();
      if (i) samples.push(elapsed);
      queries = { select: after.Com_select - before.Com_select, insert: after.Com_insert - before.Com_insert };
    }
    samples.sort((a, b) => a - b);
    console.log(JSON.stringify({ work_items: count, ...queries, median_ms: Number(((samples[2] + samples[3]) / 2).toFixed(2)), samples: 6 }));
  }
} catch (error) {
  console.error('Не удалось выполнить синтетический замер', error.code ?? 'BENCHMARK_ERROR');
  process.exitCode = 1;
} finally {
  await pool.end();
}
