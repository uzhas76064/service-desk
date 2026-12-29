import type { CreateNaryad, UpdateNaryad, ChangeStatus } from '@service-desk/shared';
import type { INaryadRepo } from '../repos/interfaces.js';
import type { Actor, NaryadListFilter } from '../repos/interfaces.js';
import type { OrganizationRepo } from '../repos/organization.repo.js';
import type { KktRepo } from '../repos/kkt.repo.js';
import { NaryadInputError } from '../repos/errors.js';

export class NaryadService {
  constructor(private repo: INaryadRepo, private organizations?: OrganizationRepo, private kkts?: KktRepo) {}

  private async resolveDirectory<T extends CreateNaryad | UpdateNaryad>(input: T): Promise<T> {
    const data = { ...input };
    if (data.client_id && this.organizations) {
      const organization = await this.organizations.getById(data.client_id);
      if (!organization) throw new NaryadInputError('Организация не найдена в справочнике');
      data.org_name ??= organization.name;
      if (!('contact_name' in data)) data.contact_name = organization.contact_name;
      if (!('phone' in data)) data.phone = organization.phone;
      if (!('phone_extra' in data)) data.phone_extra = organization.phone_extra;
    }
    if (data.kkt_id && this.kkts) {
      const kkt = await this.kkts.getById(data.kkt_id);
      if (!kkt) throw new NaryadInputError('ККТ не найдена в справочнике');
      data.kkt_model ??= kkt.name;
    }
    return data;
  }

  list(filter: NaryadListFilter) {
    return this.repo.list(filter);
  }

  getById(id: number) {
    return this.repo.getById(id);
  }

  async create(data: CreateNaryad, actor: Actor, portalKey?: string) {
    return this.repo.create(await this.resolveDirectory(data), actor, portalKey);
  }

  async update(id: number, data: UpdateNaryad, actor: Actor) {
    return this.repo.update(id, await this.resolveDirectory(data), actor);
  }

  changeStatus(id: number, data: ChangeStatus, actor: Actor) {
    return this.repo.changeStatus(id, data.status, data.version, {
      comment: data.comment,
      resolution: data.resolution,
      cancel_reason: data.cancel_reason,
      hold_reason: data.hold_reason,
    }, actor);
  }

  grabFromPool(naryadId: number, executorId: number, actor?: Actor) {
    return this.repo.grabFromPool(naryadId, executorId, actor);
  }
}
