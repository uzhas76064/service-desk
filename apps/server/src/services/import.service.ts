import ExcelJS from 'exceljs';
import { parse as csvParse } from 'csv-parse/sync';
import { createNaryadSchema, isCalendarDate, normalizePhone } from '@service-desk/shared';
import type { ImportBatch, ImportRowError } from '@service-desk/shared';
import type { IImportBatchRepo, INaryadRepo, Actor } from '../repos/interfaces.js';

const KNOWN_FIELDS: Record<string, string> = {
  title: 'title',
  'название': 'title',
  'место': 'title',
  'наименование': 'title',
  'организация': 'org_name',
  org_name: 'org_name',
  'адрес': 'address',
  address: 'address',
  'телефон': 'phone',
  phone: 'phone',
  'контакт': 'contact_name',
  contact_name: 'contact_name',
  'дата': 'planned_date',
  planned_date: 'planned_date',
  'время': 'planned_time',
  planned_time: 'planned_time',
  'описание': 'description',
  description: 'description',
  'заметки': 'description',
  'модель': 'kkt_model',
  kkt_model: 'kkt_model',
  'серийный': 'kkt_serial',
  kkt_serial: 'kkt_serial',
  'приоритет': 'priority',
  priority: 'priority',
  'выезд': 'is_onsite',
  is_onsite: 'is_onsite',
};

export class ImportInputError extends Error {}

const targetFields = new Set(Object.values(KNOWN_FIELDS));

function cellText(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object' && 'result' in value) return cellText(value.result);
  if (value && typeof value === 'object' && 'text' in value) return String(value.text);
  if (value && typeof value === 'object' && 'richText' in value && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join('');
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

export class ImportService {
  constructor(
    private batchRepo: IImportBatchRepo,
    private naryadRepo: INaryadRepo,
  ) {}

  async parseFile(buffer: Buffer, filename: string): Promise<{ headers: string[]; preview: Record<string, string>[]; suggestedMapping: Record<string, string> }> {
    const rows = await this.readRows(buffer, filename);
    const headers = this.headers(rows);
    const preview = rows.slice(1).filter((row) => row.some((value) => value.trim())).slice(0, 5)
      .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));

    const suggestedMapping: Record<string, string> = Object.create(null);
    for (const header of headers) {
      const lower = header.toLowerCase().trim();
      if (Object.hasOwn(KNOWN_FIELDS, lower) && !Object.values(suggestedMapping).includes(KNOWN_FIELDS[lower])) {
        suggestedMapping[header] = KNOWN_FIELDS[lower];
      }
    }

    return { headers, preview, suggestedMapping };
  }

  async runImport(
    buffer: Buffer,
    filename: string,
    mapping: Record<string, string>,
    actor: Actor,
  ): Promise<ImportBatch> {
    const rows = await this.readRows(buffer, filename);
    const headers = this.headers(rows);
    const mappings = Object.entries(mapping).filter(([, field]) => field !== '');
    const fields = new Set(mappings.map(([, field]) => field));
    if (!fields.has('title') || mappings.length !== fields.size ||
        mappings.some(([column, field]) => !headers.includes(column) || !targetFields.has(field))) {
      throw new ImportInputError('Сопоставьте колонку «Название» и выберите отдельную колонку для каждого поля');
    }
    if (actor.id == null || actor.type !== 'user') throw new ImportInputError('Импорт доступен сотруднику');
    const batch = await this.batchRepo.create({
      filename,
      mapping,
      created_by: actor.id,
    });

    const dataRows = rows.slice(1);
    let ok = 0;
    let failed = 0;
    const errors: ImportRowError[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (!row.some((value) => value.trim())) continue;
      const rowNum = i + 2;

      try {
        const mapped = Object.fromEntries(mappings.map(([column, field]) =>
          [field, (row[headers.indexOf(column)] ?? '').trim()]));
        const phone = normalizePhone(mapped.phone);
        const date = mapped.planned_date ? this.parseDate(mapped.planned_date) : null;
        const field = mapped.phone && !phone ? 'phone' : mapped.planned_date && !date ? 'planned_date' : null;
        if (field) {
          errors.push({ row: rowNum, field, message: field === 'phone' ? 'Некорректный номер телефона' : 'Некорректная дата' });
          failed++;
          continue;
        }

        const priority = mapped.priority?.toLowerCase();
        const parsed = createNaryadSchema.safeParse({
          title: mapped.title,
          org_name: mapped.org_name || null,
          address: mapped.address || null,
          contact_name: mapped.contact_name || null,
          phone,
          contacts_raw: mapped.phone || null,
          description: mapped.description || null,
          planned_date: date,
          planned_time: mapped.planned_time?.match(/^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2}:\d{2})/)?.[1] ?? (mapped.planned_time || null),
          kkt_model: mapped.kkt_model || null,
          kkt_serial: mapped.kkt_serial || null,
          priority: priority === 'urgent' || priority === 'срочный' ? 'urgent' : 'normal',
          is_onsite: ['1', 'да', 'true'].includes(mapped.is_onsite?.toLowerCase()),
        });
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          errors.push({ row: rowNum, field: issue.path.join('.'), message: issue.message });
          failed++;
          continue;
        }

        await this.naryadRepo.create(parsed.data, actor, undefined, batch.id);
        ok++;
      } catch (error) {
        console.error('Ошибка записи строки импорта', batch.id, rowNum, (error as { code?: string })?.code);
        errors.push({ row: rowNum, field: '', message: 'Не удалось сохранить наряд' });
        failed++;
      }
    }

    await this.batchRepo.updateCounts(batch.id, ok + failed, ok, failed, errors);
    return (await this.batchRepo.getById(batch.id))!;
  }

  private parseDate(val: string): string | null {
    const iso = val.match(/^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/)?.[1];
    if (iso && isCalendarDate(iso)) return iso;
    const parts = val.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
    if (parts) {
      const year = parts[3].length === 2 ? '20' + parts[3] : parts[3];
      const date = `${year}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
      return isCalendarDate(date) ? date : null;
    }
    return null;
  }

  private headers(rows: string[][]) {
    if (!rows[0]?.some((value) => value.trim())) throw new ImportInputError('Первая строка должна содержать заголовки');
    const headers = Array.from(rows[0], (value, index) => value?.trim() || `Колонка ${index + 1}`);
    if (new Set(headers).size !== headers.length) throw new ImportInputError('Заголовки колонок должны быть уникальными');
    return headers;
  }

  private async readRows(buffer: Buffer, filename: string): Promise<string[][]> {
    const ext = filename.toLowerCase().split('.').pop();
    if (ext === 'csv' || ext === 'tsv') {
      const header = buffer.toString('utf8').split(/\r?\n/, 1)[0].replace(/"(?:[^"]|"")*"/g, '');
      const separator = header.split(';').length > header.split(',').length ? ';' : ',';
      try {
        return csvParse(buffer, { delimiter: ext === 'tsv' ? '\t' : separator, relax_column_count: true, bom: true });
      } catch {
        throw new ImportInputError('Не удалось разобрать таблицу. Проверьте разделитель и кодировку UTF-8');
      }
    }

    const wb = new ExcelJS.Workbook();
    if (ext !== 'xlsx') throw new ImportInputError('Загрузите файл XLSX, CSV или TSV');
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new ImportInputError('Не удалось прочитать книгу XLSX');
    }

    const sheet = wb.worksheets[0];
    if (!sheet) throw new ImportInputError('Пустая книга');

    if (sheet.rowCount > 50_000) throw new ImportInputError('В книге больше 50 000 строк');
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      rows.push(Array.from((row.values as unknown[]).slice(1), cellText));
    });
    return rows;
  }
}
