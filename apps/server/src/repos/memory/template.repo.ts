import type { NaryadTemplate, CreateTemplate, UpdateTemplate } from '@service-desk/shared';
import type { ITemplateRepo } from '../interfaces.js';
import { templates as seed } from '../fixtures.js';

export class MemoryTemplateRepo implements ITemplateRepo {
  private items: NaryadTemplate[] = [...seed];
  private nextId = Math.max(...seed.map((t) => t.id)) + 1;

  async list(): Promise<NaryadTemplate[]> {
    return [...this.items];
  }

  async getById(id: number): Promise<NaryadTemplate | null> {
    return this.items.find((t) => t.id === id) ?? null;
  }

  async create(data: CreateTemplate, userId: number | null): Promise<NaryadTemplate> {
    const tpl: NaryadTemplate = {
      id: this.nextId++,
      name: data.name,
      payload: data.payload,
      created_by: userId,
      created_at: new Date().toISOString(),
    };
    this.items.push(tpl);
    return tpl;
  }

  async update(id: number, data: UpdateTemplate): Promise<NaryadTemplate | null> {
    const tpl = this.items.find((t) => t.id === id);
    if (!tpl) return null;
    if (data.name !== undefined) tpl.name = data.name;
    if (data.payload !== undefined) tpl.payload = data.payload;
    return tpl;
  }

  async remove(id: number): Promise<boolean> {
    const idx = this.items.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    this.items.splice(idx, 1);
    return true;
  }
}
