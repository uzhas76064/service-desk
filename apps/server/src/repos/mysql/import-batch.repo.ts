import type { ImportBatch, ImportRowError } from '@service-desk/shared';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { IImportBatchRepo } from '../interfaces.js';

export class MysqlImportBatchRepo implements IImportBatchRepo {
  constructor(private pool: Pool) {}

  async create(data: Pick<ImportBatch, 'filename' | 'mapping' | 'created_by'>): Promise<ImportBatch> {
    const [result] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO import_batches (filename, mapping, created_by) VALUES (?, ?, ?)',
      [data.filename, JSON.stringify(data.mapping), data.created_by],
    );
    return (await this.getById(result.insertId))!;
  }

  async getById(id: number) {
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM import_batches WHERE id = ?', [id]);
    return rows[0] ? this.map(rows[0]) : null;
  }

  async list() {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM import_batches ORDER BY id DESC');
    return rows.map((row) => this.map(row));
  }

  async updateCounts(id: number, rowsTotal: number, rowsOk: number, rowsFailed: number, errors: ImportRowError[]) {
    await this.pool.execute(
      'UPDATE import_batches SET rows_total = ?, rows_ok = ?, rows_failed = ?, errors = ? WHERE id = ?',
      [rowsTotal, rowsOk, rowsFailed, JSON.stringify(errors), id],
    );
    return this.getById(id);
  }

  private map(row: RowDataPacket): ImportBatch {
    return {
      id: row.id, filename: row.filename, rows_total: row.rows_total, rows_ok: row.rows_ok,
      rows_failed: row.rows_failed, created_by: row.created_by,
      created_at: row.created_at.toISOString(),
      mapping: typeof row.mapping === 'string' ? JSON.parse(row.mapping) : row.mapping,
      errors: (typeof row.errors === 'string' ? JSON.parse(row.errors) : row.errors) ?? [],
    };
  }
}
