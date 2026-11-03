import type { WorkType, CreateWorkType, UpdateWorkType } from '@service-desk/shared';
import type { IWorkTypeRepo } from '../interfaces.js';
import { workTypes as seed } from '../fixtures.js';

export class MemoryWorkTypeRepo implements IWorkTypeRepo {
  private items: WorkType[] = [...seed];
  private nextId = Math.max(...seed.map((w) => w.id)) + 1;

  async list(): Promise<WorkType[]> {
    return [...this.items].sort((a, b) => a.sort - b.sort);
  }

  async getById(id: number): Promise<WorkType | null> {
    return this.items.find((w) => w.id === id) ?? null;
  }

  async create(data: CreateWorkType): Promise<WorkType> {
    const wt: WorkType = {
      id: this.nextId++,
      legacy_id: null,
      name: data.name,
      coefficient: data.coefficient,
      sort: data.sort,
      active: data.active,
    };
    this.items.push(wt);
    return wt;
  }

  async update(id: number, data: UpdateWorkType): Promise<WorkType | null> {
    const wt = this.items.find((w) => w.id === id);
    if (!wt) return null;
    if (data.name !== undefined) wt.name = data.name;
    if (data.coefficient !== undefined) wt.coefficient = data.coefficient;
    if (data.sort !== undefined) wt.sort = data.sort;
    if (data.active !== undefined) wt.active = data.active;
    return wt;
  }
}
