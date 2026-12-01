import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { Executor, CreateExecutor, UpdateExecutor } from '@service-desk/shared';
import { normalizePhone } from '@service-desk/shared';
import type { IExecutorRepo } from '../interfaces.js';
import crypto from 'node:crypto';

export class MysqlExecutorRepo implements IExecutorRepo {
  constructor(private pool: Pool) {}

  async list(): Promise<Executor[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM executors ORDER BY id');
    return rows.map(this.map);
  }

  async getById(id: number): Promise<Executor | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM executors WHERE id = ?', [id]);
    return rows.length ? this.map(rows[0]) : null;
  }

  async getByTelegramId(telegramId: number): Promise<Executor | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM executors WHERE telegram_id = ?', [telegramId]);
    return rows.length ? this.map(rows[0]) : null;
  }

  async getByInviteToken(token: string): Promise<Executor | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      "SELECT * FROM executors WHERE invite_token = ? AND invite_expires > UTC_TIMESTAMP() AND status = 'invited'", [token],
    );
    return rows.length ? this.map(rows[0]) : null;
  }

  async create(data: CreateExecutor): Promise<Executor> {
    const phone = normalizePhone(data.phone);
    const [result] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO executors (full_name, phone, zone) VALUES (?, ?, ?)',
      [data.full_name, phone, data.zone ?? null],
    );
    return (await this.getById(result.insertId))!;
  }

  async update(id: number, data: UpdateExecutor): Promise<Executor | null> {
    const sets: string[] = [];
    const vals: unknown[] = [];

    if (data.full_name !== undefined) { sets.push('full_name = ?'); vals.push(data.full_name); }
    if (data.phone !== undefined) { sets.push('phone = ?'); vals.push(normalizePhone(data.phone)); }
    if (data.zone !== undefined) { sets.push('zone = ?'); vals.push(data.zone ?? null); }

    if (!sets.length) return this.getById(id);
    vals.push(id);
    const [result] = await this.pool.query<ResultSetHeader>(`UPDATE executors SET ${sets.join(', ')} WHERE id = ?`, vals);
    if (result.affectedRows === 0) return null;
    return this.getById(id);
  }

  async createInvite(executorId: number) {
    const token = crypto.randomBytes(16).toString('hex');
    const expires = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
    const [result] = await this.pool.query<ResultSetHeader>(
      "UPDATE executors SET invite_token = ?, invite_expires = ?, status = 'invited' WHERE id = ? AND telegram_id IS NULL",
      [token, expires.slice(0, 19).replace('T', ' '), executorId],
    );
    if (result.affectedRows === 0) return null;
    return { token, expires };
  }

  async activate(id: number, telegramId: number, telegramName: string, token: string): Promise<Executor | null> {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>(
        `UPDATE executors SET telegram_id = ?, telegram_name = ?, status = 'pending', invite_token = NULL, invite_expires = NULL
         WHERE id = ? AND telegram_id IS NULL AND status = 'invited' AND invite_token = ? AND invite_expires > UTC_TIMESTAMP()`,
        [telegramId, telegramName, id, token],
      );
      return result.affectedRows ? this.getById(id) : null;
    } catch (error) {
      if ((error as { code?: string })?.code === 'ER_DUP_ENTRY') return null;
      throw error;
    }
  }

  async setStatus(id: number, status: Executor['status']): Promise<Executor | null> {
    const [result] = await this.pool.query<ResultSetHeader>(
      'UPDATE executors SET status = ? WHERE id = ?', [status, id],
    );
    if (result.affectedRows === 0) return null;
    return this.getById(id);
  }

  private map(row: RowDataPacket): Executor {
    return {
      ...row,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
      invite_expires: row.invite_expires?.toISOString?.() ?? row.invite_expires,
    } as Executor;
  }
}
