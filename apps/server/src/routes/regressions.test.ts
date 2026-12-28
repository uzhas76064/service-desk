import ExcelJS from 'exceljs';
import { expect, it, vi } from 'vitest';
import { calendarDate } from '@service-desk/shared';
import { buildApp } from '../app.js';
import { signToken } from '../auth.js';
import { MemoryImportBatchRepo } from '../repos/memory/import-batch.repo.js';
import { MemoryNaryadRepo } from '../repos/memory/naryad.repo.js';
import { ImportService } from '../services/import.service.js';

const staff = { cookie: 'sd_token=' + signToken({ userId: 2, role: 'admin' }) };

it('проверяет пользователя заново на каждом /me и возвращает только публичные поля', async () => {
  const app = await buildApp({ repo: 'memory' });
  try {
    const user = (await app.appContext.userRepo.getById(2))!;
    const read = vi.spyOn(app.appContext.userRepo, 'getById');
    const response = await app.inject({ url: '/api/auth/me', headers: staff });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: user.id, login: user.login, full_name: user.full_name,
      role: user.role, executor_id: user.executor_id ?? null });
    expect(read).toHaveBeenCalledTimes(1);
    read.mockResolvedValue({ ...user, full_name: 'Новое имя', role: 'admin', executor_id: 4 });
    expect((await app.inject({ url: '/api/auth/me', headers: staff })).json()).toMatchObject({
      full_name: 'Новое имя', role: 'admin', executor_id: 4,
    });
    read.mockResolvedValue({ ...user, active: false });
    expect((await app.inject({ url: '/api/auth/me', headers: staff })).statusCode).toBe(401);
  } finally {
    await app.close();
  }
});

it('использует текущую роль и блокирует отключённую учётную запись', async () => {
  const app = await buildApp({ repo: 'memory' });
  try {
    const write = () => app.inject({
      method: 'POST', url: '/api/work-types', headers: staff, payload: { name: 'Закрытый справочник' },
    });
    expect((await write()).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/work-types', headers: staff })).statusCode).toBe(200);
    const user = await app.appContext.userRepo.getById(2);
    vi.spyOn(app.appContext.userRepo, 'getById').mockResolvedValue({ ...user!, active: false });
    expect((await app.inject({ url: '/api/naryads', headers: staff })).statusCode).toBe(401);
  } finally {
    await app.close();
  }
});

it('фильтрует удалённые наряды и отмечает изменение видов работ в журнале', async () => {
  const app = await buildApp({ repo: 'memory' });
  try {
    const { data } = (await app.inject({ url: '/api/naryads?is_onsite=false', headers: staff })).json();
    expect(data.length).toBeGreaterThan(0);
    expect(data.every((row: { is_onsite: boolean }) => row.is_onsite === false)).toBe(true);
    const created = await app.inject({
      method: 'POST', url: '/api/naryads', headers: staff, payload: { title: 'Тест состава работ' },
    });
    const { id, version } = created.json();
    const patch = (payload: object) => app.inject({ method: 'PUT', url: `/api/naryads/${id}`, headers: staff, payload });
    expect((await patch({ version })).json().version).toBe(version);
    const changed = await patch({ version, work_items: [{ work_type_id: 1, qty: 2 }] });
    expect(changed.json()).toMatchObject({ version: version + 1, work_items: [{ work_type_id: 1, qty: 2 }] });
    expect(changed.json().events.at(-1).changes).toMatchObject({ work_items: { old: [], new: [{ work_type_id: 1, qty: 2 }] } });
    expect((await patch({ version, title: 'Устаревшая версия' })).statusCode).toBe(409);
    expect((await patch({ version: version + 1, planned_date: '2026-02-30' })).statusCode).toBe(400);
  } finally {
    await app.close();
  }
});

it('импортирует даты XLSX, сохраняет связь с пакетом и сообщает об ошибке с номером строки', async () => {
  const orders = new MemoryNaryadRepo();
  const importer = new ImportService(new MemoryImportBatchRepo(), orders);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Наряды');
  sheet.addRow(['Название', 'Дата', 'Телефон']);
  sheet.addRow(['Синтетический импорт', new Date('2026-12-01T00:00:00Z'), '+79161234567']);
  sheet.getRow(4).values = ['Неверная дата', '30.02.2026'];
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer() as ArrayBuffer);
  const { suggestedMapping } = await importer.parseFile(buffer, 'test.xlsx');
  const batch = await importer.runImport(buffer, 'test.xlsx', suggestedMapping, { id: 1, type: 'user' });
  expect(batch).toMatchObject({ rows_ok: 1, rows_failed: 1, errors: [{ row: 4, field: 'planned_date' }] });
  const { data } = await orders.list({ search: 'Синтетический импорт', page: 1, per_page: 5, sort_by: 'id', sort_dir: 'desc' });
  expect(data[0]).toMatchObject({ source: 'import', import_batch_id: batch.id, planned_date: '2026-12-01' });
  const csv = await importer.parseFile(Buffer.from('Название;Адрес\n"Часть, часть";Адрес'), 'test.csv');
  expect(csv.headers).toEqual(['Название', 'Адрес']);
  expect(calendarDate(new Date('2026-11-30T21:01:00Z'))).toBe('2026-12-01');
});
