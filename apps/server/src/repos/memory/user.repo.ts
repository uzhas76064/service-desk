import type { User } from '@service-desk/shared';
import type { IUserRepo, NewExecutorAccount } from '../interfaces.js';
import { users as seed } from '../fixtures.js';

export class MemoryUserRepo implements IUserRepo {
  private users: User[] = [...seed];

  async getByLogin(login: string): Promise<User | null> {
    return this.users.find((u) => u.active && u.login.toLowerCase() === login.toLowerCase()) ?? null;
  }

  async getById(id: number): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async getNames(ids: number[]): Promise<Map<number, string>> {
    const wanted = new Set(ids);
    return new Map(this.users.filter((user) => wanted.has(user.id)).map((user) => [user.id, user.full_name]));
  }

  async getExecutorAccountIds(): Promise<Set<number>> {
    return new Set(this.users.flatMap((user) => user.executor_id == null ? [] : [user.executor_id]));
  }

  async createExecutorAccount(data: NewExecutorAccount): Promise<User | null> {
    if (this.users.some((u) => u.executor_id === data.executor_id ||
      u.login.toLowerCase() === data.login.toLowerCase())) return null;
    const user: User = {
      ...data,
      id: Math.max(...this.users.map((u) => u.id), 0) + 1,
      role: 'manager',
      active: true,
      created_at: new Date().toISOString(),
    };
    this.users.push(user);
    return user;
  }
}
