import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { User } from '@service-desk/shared';
import type { IUserRepo } from '../interfaces.js';

export class MysqlUserRepo implements IUserRepo {
  constructor(private pool: Pool) {}

  async getByLogin(login: string): Promise<User | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM users WHERE login = ? AND active = 1', [login],
    );
    return rows.length ? this.map(rows[0]) : null;
  }

  async getById(id: number): Promise<User | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM users WHERE id = ?', [id]);
    return rows.length ? this.map(rows[0]) : null;
  }

  private map(row: RowDataPacket): User {
    return {
      ...row,
      active: !!row.active,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
    } as User;
  }
}
