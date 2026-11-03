import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { WorkType, CreateWorkType, UpdateWorkType } from '@service-desk/shared';
import type { IWorkTypeRepo } from '../interfaces.js';

export class MysqlWorkTypeRepo implements IWorkTypeRepo {
  constructor(private pool: Pool) {}

  async list(): Promise<WorkType[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM work_types ORDER BY sort, id');
    return rows.map(this.map);
  }

  async getById(id: number): Promise<WorkType | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM work_types WHERE id = ?', [id]);
    return rows.length ? this.map(rows[0]) : null;
  }

  async create(data: CreateWorkType): Promise<WorkType> {
    const [result] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO work_types (name, coefficient, sort, active) VALUES (?, ?, ?, ?)',
      [data.name, data.coefficient, data.sort, data.active ? 1 : 0],
    );
    return (await this.getById(result.insertId))!;
  }

  async update(id: number, data: UpdateWorkType): Promise<WorkType | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];

    if (data.name !== undefined) { sets.push('name = ?'); vals.push(data.name); }
    if (data.coefficient !== undefined) { sets.push('coefficient = ?'); vals.push(data.coefficient); }
    if (data.sort !== undefined) { sets.push('sort = ?'); vals.push(data.sort); }
    if (data.active !== undefined) { sets.push('active = ?'); vals.push(data.active ? 1 : 0); }

    if (!sets.length) return this.getById(id);
    vals.push(id);
    const [result] = await this.pool.query<ResultSetHeader>(`UPDATE work_types SET ${sets.join(', ')} WHERE id = ?`, vals);
    if (result.affectedRows === 0) return null;
    return this.getById(id);
  }

  private map(row: RowDataPacket): WorkType {
    return {
      ...row,
      active: !!row.active,
      coefficient: Number(row.coefficient),
    } as WorkType;
  }
}
