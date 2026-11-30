import type { CreateNaryad, UpdateNaryad, ChangeStatus, ListNaryadsFilter, NaryadStatus } from '@service-desk/shared';
import { canTransition } from '@service-desk/shared';
import type { INaryadRepo } from '../repos/interfaces.js';
import type { Actor } from '../repos/interfaces.js';

export class NaryadService {
  constructor(private repo: INaryadRepo) {}

  list(filter: ListNaryadsFilter) {
    return this.repo.list(filter);
  }

  getById(id: number) {
    return this.repo.getById(id);
  }

  create(data: CreateNaryad, actor: Actor, portalKey?: string) {
    return this.repo.create(data, actor, portalKey);
  }

  update(id: number, data: UpdateNaryad, actor: Actor) {
    return this.repo.update(id, data, actor);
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
