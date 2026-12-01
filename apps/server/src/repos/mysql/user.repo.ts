import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { User } from '@service-desk/shared';
import type { IUserRepo, NewExecutorAccount } from '../interfaces.js';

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

  async getNames(ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id, full_name FROM users WHERE id IN (?)', [ids],
    );
    return new Map(rows.map((row) => [row.id, row.full_name]));
  }

  async getExecutorAccountIds(): Promise<Set<number>> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT executor_id FROM users WHERE executor_id IS NOT NULL',
    );
    return new Set(rows.map((row) => row.executor_id));
  }

  async createExecutorAccount(data: NewExecutorAccount): Promise<User | null> {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>(
        "INSERT INTO users (login, password_hash, full_name, role, executor_id) VALUES (?, ?, ?, 'manager', ?)",
        [data.login, data.password_hash, data.full_name, data.executor_id],
      );
      return this.getById(result.insertId);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ER_DUP_ENTRY') return null;
      throw error;
    }
  }

  private map(row: RowDataPacket): User {
    return {
      ...row,
      active: !!row.active,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
    } as User;
  }
}
