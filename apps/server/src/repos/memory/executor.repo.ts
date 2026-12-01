import type { Executor, CreateExecutor, UpdateExecutor } from '@service-desk/shared';
import { normalizePhone } from '@service-desk/shared';
import type { IExecutorRepo } from '../interfaces.js';
import { executors as seed } from '../fixtures.js';
import crypto from 'node:crypto';

export class MemoryExecutorRepo implements IExecutorRepo {
  private executors: Executor[] = seed.map((row) => ({ ...row }));
  private nextId = Math.max(...seed.map((e) => e.id)) + 1;

  async list(): Promise<Executor[]> {
    return [...this.executors];
  }

  async getById(id: number): Promise<Executor | null> {
    return this.executors.find((e) => e.id === id) ?? null;
  }

  async getByTelegramId(telegramId: number): Promise<Executor | null> {
    return this.executors.find((e) => e.telegram_id === telegramId) ?? null;
  }

  async getByInviteToken(token: string): Promise<Executor | null> {
    return this.executors.find((e) => e.invite_token === token && e.status === 'invited' &&
      e.invite_expires && Date.parse(e.invite_expires) > Date.now()) ?? null;
  }

  async create(data: CreateExecutor): Promise<Executor> {
    const executor: Executor = {
      id: this.nextId++,
      legacy_id: null,
      full_name: data.full_name,
      phone: normalizePhone(data.phone),
      zone: data.zone ?? null,
      telegram_id: null,
      telegram_name: null,
      status: 'invited',
      invite_token: null,
      invite_expires: null,
      created_at: new Date().toISOString(),
    };
    this.executors.push(executor);
    return executor;
  }

  async update(id: number, data: UpdateExecutor): Promise<Executor | null> {
    const e = this.executors.find((x) => x.id === id);
    if (!e) return null;
    if (data.full_name !== undefined) e.full_name = data.full_name;
    if (data.phone !== undefined) e.phone = normalizePhone(data.phone);
    if (data.zone !== undefined) e.zone = data.zone ?? null;
    return e;
  }

  async createInvite(executorId: number) {
    const e = this.executors.find((x) => x.id === executorId);
    if (!e || e.telegram_id != null) return null;
    const token = crypto.randomBytes(16).toString('hex');
    const expires = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
    e.invite_token = token;
    e.invite_expires = expires;
    e.status = 'invited';
    return { token, expires };
  }

  async activate(id: number, telegramId: number, telegramName: string, token: string): Promise<Executor | null> {
    const e = this.executors.find((x) => x.id === id && x.telegram_id == null && x.status === 'invited' &&
      x.invite_token === token && x.invite_expires && Date.parse(x.invite_expires) > Date.now());
    if (!e || this.executors.some((x) => x.telegram_id === telegramId)) return null;
    e.telegram_id = telegramId;
    e.telegram_name = telegramName;
    e.status = 'pending';
    e.invite_token = null;
    e.invite_expires = null;
    return e;
  }

  async setStatus(id: number, status: Executor['status']): Promise<Executor | null> {
    const e = this.executors.find((x) => x.id === id);
    if (!e) return null;
    e.status = status;
    return e;
  }
}
