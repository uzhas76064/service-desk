import type { Kkt } from '@service-desk/shared';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export interface KktRepo {
  list(): Promise<Kkt[]>;
  getById(id: number): Promise<Kkt | null>;
  create(name: string): Promise<Kkt | 'duplicate'>;
  update(id: number, name: string): Promise<Kkt | 'duplicate' | null>;
}

export class MemoryKktRepo implements KktRepo {
  private entries: Kkt[] = [];
  async list() { return structuredClone(this.entries).sort((a, b) => a.name.localeCompare(b.name, 'ru')); }
  async getById(id: number) { return structuredClone(this.entries.find((entry) => entry.id === id) ?? null); }
  async create(name: string) {
    if (this.entries.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) return 'duplicate' as const;
    const entry = { id: this.entries.length + 1, name };
    this.entries.push(entry);
    return { ...entry };
  }
  async update(id: number, name: string) {
    const entry = this.entries.find((entry) => entry.id === id);
    if (!entry) return null;
    if (this.entries.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase())) return 'duplicate' as const;
    entry.name = name;
    return { ...entry };
  }
}

export class MysqlKktRepo implements KktRepo {
  constructor(private pool: Pool) {}
  async list() {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT id, name FROM kkts ORDER BY name, id');
    return rows as Kkt[];
  }
  async getById(id: number) {
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT id, name FROM kkts WHERE id=?', [id]);
    return (rows[0] as Kkt | undefined) ?? null;
  }
  async create(name: string) {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>('INSERT INTO kkts (name) VALUES (?)', [name]);
      return { id: result.insertId, name };
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return 'duplicate' as const;
      throw error;
    }
  }
  async update(id: number, name: string) {
    try {
      const [result] = await this.pool.execute<ResultSetHeader>('UPDATE kkts SET name=? WHERE id=?', [name, id]);
      return result.affectedRows ? { id, name } : this.getById(id);
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return 'duplicate' as const;
      throw error;
    }
  }
}
