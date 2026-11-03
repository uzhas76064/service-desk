import type { User } from '@service-desk/shared';
import type { IUserRepo } from '../interfaces.js';
import { users as seed } from '../fixtures.js';

export class MemoryUserRepo implements IUserRepo {
  private users: User[] = [...seed];

  async getByLogin(login: string): Promise<User | null> {
    return this.users.find((u) => u.login === login) ?? null;
  }

  async getById(id: number): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}
