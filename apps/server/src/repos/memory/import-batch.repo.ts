import type { ImportBatch, ImportRowError } from '@service-desk/shared';
import type { IImportBatchRepo } from '../interfaces.js';

export class MemoryImportBatchRepo implements IImportBatchRepo {
  private batches: ImportBatch[] = [];
  private nextId = 1;

  async create(data: { filename: string; mapping: Record<string, string> | null; created_by: number }): Promise<ImportBatch> {
    const batch: ImportBatch = {
      id: this.nextId++,
      filename: data.filename,
      rows_total: 0,
      rows_ok: 0,
      rows_failed: 0,
      mapping: data.mapping,
      errors: [],
      created_by: data.created_by,
      created_at: new Date().toISOString(),
    };
    this.batches.push(batch);
    return batch;
  }

  async getById(id: number): Promise<ImportBatch | null> {
    return this.batches.find((b) => b.id === id) ?? null;
  }

  async list(): Promise<ImportBatch[]> {
    return [...this.batches].reverse();
  }

  async updateCounts(id: number, rowsTotal: number, rowsOk: number, rowsFailed: number, errors: ImportRowError[]): Promise<ImportBatch | null> {
    const b = this.batches.find((x) => x.id === id);
    if (!b) return null;
    b.rows_total = rowsTotal;
    b.rows_ok = rowsOk;
    b.rows_failed = rowsFailed;
    b.errors = errors;
    return b;
  }
}
