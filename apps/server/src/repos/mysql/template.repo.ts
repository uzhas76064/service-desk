import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { NaryadTemplate, CreateTemplate, UpdateTemplate } from '@service-desk/shared';
import type { ITemplateRepo } from '../interfaces.js';

export class MysqlTemplateRepo implements ITemplateRepo {
  constructor(private pool: Pool) {}

  async list(): Promise<NaryadTemplate[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM naryad_templates ORDER BY id');
    return rows.map(this.map);
  }

  async getById(id: number): Promise<NaryadTemplate | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM naryad_templates WHERE id = ?', [id]);
    return rows.length ? this.map(rows[0]) : null;
  }

  async create(data: CreateTemplate, userId: number | null): Promise<NaryadTemplate> {
    const [result] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO naryad_templates (name, payload, created_by) VALUES (?, ?, ?)',
      [data.name, JSON.stringify(data.payload), userId],
    );
    return (await this.getById(result.insertId))!;
  }

  async update(id: number, data: UpdateTemplate): Promise<NaryadTemplate | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];

    if (data.name !== undefined) { sets.push('name = ?'); vals.push(data.name); }
    if (data.payload !== undefined) { sets.push('payload = ?'); vals.push(JSON.stringify(data.payload)); }

    if (!sets.length) return this.getById(id);
    vals.push(id);
    const [result] = await this.pool.query<ResultSetHeader>(`UPDATE naryad_templates SET ${sets.join(', ')} WHERE id = ?`, vals);
    if (result.affectedRows === 0) return null;
    return this.getById(id);
  }

  async remove(id: number): Promise<boolean> {
    const [result] = await this.pool.query<ResultSetHeader>('DELETE FROM naryad_templates WHERE id = ?', [id]);
    return result.affectedRows > 0;
  }

  private map(row: RowDataPacket): NaryadTemplate {
    return {
      ...row,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
    } as NaryadTemplate;
  }
}
