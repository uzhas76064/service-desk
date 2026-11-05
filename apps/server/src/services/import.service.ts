import ExcelJS from 'exceljs';
import { parse as csvParse } from 'csv-parse/sync';
import { normalizePhone } from '@service-desk/shared';
import type { ImportBatch, ImportRowError, CreateNaryad } from '@service-desk/shared';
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

export class ImportService {
  constructor(
    private batchRepo: IImportBatchRepo,
    private naryadRepo: INaryadRepo,
  ) {}

  async parseFile(buffer: Buffer, filename: string): Promise<{ headers: string[]; preview: Record<string, string>[]; suggestedMapping: Record<string, string> }> {
    const rows = await this.readRows(buffer, filename);
    if (rows.length === 0) throw new Error('Файл пуст');

    const headers = rows[0].map(String);
    const preview = rows.slice(1, 6).map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => { obj[h] = String(row[i] ?? ''); });
      return obj;
    });

    const suggestedMapping: Record<string, string> = {};
    for (const header of headers) {
      const lower = header.toLowerCase().trim();
      if (KNOWN_FIELDS[lower]) {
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
    const batch = await this.batchRepo.create({
      filename,
      mapping,
      created_by: actor.id as number,
    });

    const rows = await this.readRows(buffer, filename);
    if (rows.length < 2) {
      await this.batchRepo.updateCounts(batch.id, 0, 0, 0, []);
      return (await this.batchRepo.getById(batch.id))!;
    }

    const headers = rows[0].map(String);
    const dataRows = rows.slice(1);
    let ok = 0;
    let failed = 0;
    const errors: ImportRowError[] = [];

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      const rowNum = i + 2;

      try {
        const raw: Record<string, string> = {};
        headers.forEach((h, j) => { raw[h] = String(row[j] ?? '').trim(); });

        const mapped: Record<string, string> = {};
        for (const [col, field] of Object.entries(mapping)) {
          if (raw[col] !== undefined && raw[col] !== '') {
            mapped[field] = raw[col];
          }
        }

        if (!mapped.title) {
          errors.push({ row: rowNum, field: 'title', message: 'Название обязательно' });
          failed++;
          continue;
        }

        const data: CreateNaryad = {
          title: mapped.title,
          org_name: mapped.org_name || null,
          address: mapped.address || null,
          contact_name: mapped.contact_name || null,
          phone: mapped.phone ? (normalizePhone(mapped.phone) ?? mapped.phone) : null,
          description: mapped.description || null,
          planned_date: mapped.planned_date ? this.parseDate(mapped.planned_date) : null,
          planned_time: mapped.planned_time || null,
          kkt_model: mapped.kkt_model || null,
          kkt_serial: mapped.kkt_serial || null,
          priority: mapped.priority === 'urgent' || mapped.priority === 'срочный' ? 'urgent' : 'normal',
          is_onsite: mapped.is_onsite === '1' || mapped.is_onsite === 'да' || mapped.is_onsite === 'true',
          in_settlement: true,
          work_items: [],
        };

        await this.naryadRepo.create(
          { ...data, source: 'import' as any, import_batch_id: batch.id } as any,
          actor,
        );
        ok++;
      } catch (e: any) {
        errors.push({ row: rowNum, field: '', message: e.message || 'Ошибка создания' });
        failed++;
      }
    }

    await this.batchRepo.updateCounts(batch.id, dataRows.length, ok, failed, errors);
    return (await this.batchRepo.getById(batch.id))!;
  }

  private parseDate(val: string): string | null {
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    const parts = val.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
    if (parts) {
      const year = parts[3].length === 2 ? '20' + parts[3] : parts[3];
      return `${year}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
    }
    return null;
  }

  private async readRows(buffer: Buffer, filename: string): Promise<unknown[][]> {
    const ext = filename.toLowerCase().split('.').pop();
    if (ext === 'csv' || ext === 'tsv') {
      return csvParse(buffer, {
        delimiter: ext === 'tsv' ? '\t' : ',',
        relax_column_count: true,
        bom: true,
      });
    }

    const wb = new ExcelJS.Workbook();
    if (ext === 'xlsx' || ext === 'xls') {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } else {
      throw new Error(`Неподдерживаемый формат: ${ext}`);
    }

    const sheet = wb.worksheets[0];
    if (!sheet) throw new Error('Пустая книга');

    const rows: unknown[][] = [];
    sheet.eachRow((row) => {
      rows.push(row.values ? (row.values as unknown[]).slice(1) : []);
    });
    return rows;
  }
}
