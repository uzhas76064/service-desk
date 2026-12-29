import type {
  Naryad, NaryadWithItems, NaryadDetail, NaryadEvent, NaryadWorkItem, NaryadPhoto,
  CreateNaryad, UpdateNaryad, NaryadStatus, WorkItemInput, PaginatedResult,
} from '@service-desk/shared';
import { calendarDate, canTransition, needsExecutor, normalizePhone } from '@service-desk/shared';
import type { INaryadRepo, Actor, NaryadListFilter } from '../interfaces.js';
import { VersionConflictError, InvalidTransitionError, NaryadInputError, NaryadNotFoundError } from '../errors.js';
import * as fix from '../fixtures.js';

export { VersionConflictError, InvalidTransitionError };

export class MemoryNaryadRepo implements INaryadRepo {
  private naryads: Naryad[] = fix.naryads.map((row) => ({ ...row }));
  private workItems: NaryadWorkItem[] = [...fix.naryadWorkItems];
  private events: NaryadEvent[] = [...fix.naryadEvents];
  private photos: NaryadPhoto[] = [];
  private nextId = Math.max(...fix.naryads.map((n) => n.id)) + 1;
  private nextWiId = fix.naryadWorkItems.length + 1;
  private nextEvId = fix.naryadEvents.length + 1;
  private nextPhId = 1;

  async list(filter: NaryadListFilter): Promise<PaginatedResult<NaryadWithItems>> {
    let rows = [...this.naryads];

    if (filter.status) rows = rows.filter((r) => r.status === filter.status);
    if (filter.statuses?.length) rows = rows.filter((r) => filter.statuses!.includes(r.status));
    if (filter.period) {
      const { from, to } = filter.period;
      rows = rows.filter((r) => {
        const date = r.planned_date ?? calendarDate(new Date(r.created_at));
        return date >= from && date < to;
      });
    }
    if (filter.executor_id) rows = rows.filter((r) => r.executor_id === filter.executor_id);
    if (filter.is_onsite !== undefined) rows = rows.filter((r) => r.is_onsite === filter.is_onsite);
    if (filter.date_from) rows = rows.filter((r) => r.planned_date && r.planned_date >= filter.date_from!);
    if (filter.date_to) rows = rows.filter((r) => r.planned_date && r.planned_date <= filter.date_to!);
    if (filter.overdue) {
      const today = calendarDate();
      rows = rows.filter((r) =>
        r.planned_date && r.planned_date < today && !['done', 'cancelled'].includes(r.status),
      );
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      rows = rows.filter((r) =>
        [r.title, r.org_name, r.address, r.contacts_raw, r.description, r.resolution, r.phone]
          .some((f) => f?.toLowerCase().includes(q)),
      );
    }

    const dir = filter.sort_dir === 'desc' ? -1 : 1;
    const key = filter.sort_by as keyof Naryad;
    rows.sort((a, b) => {
      const av = a[key], bv = b[key];
      if (av == null && bv == null) return b.id - a.id;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return b.id - a.id;
    });

    const total = rows.length;
    const start = (filter.page - 1) * filter.per_page;
    const data = rows.slice(start, start + filter.per_page).map((r) => this.withItems(r));
    return { data, total, page: filter.page, per_page: filter.per_page };
  }

  async getById(id: number): Promise<NaryadDetail | null> {
    const n = this.naryads.find((r) => r.id === id);
    if (!n) return null;
    return {
      ...this.withItems(n),
      events: this.events.filter((e) => e.naryad_id === id).sort((a, b) => a.id - b.id),
      photos: this.photos.filter((p) => p.naryad_id === id),
    };
  }

  async create(data: CreateNaryad, actor: Actor, _portalKey?: string, importBatchId?: number): Promise<NaryadDetail> {
    const now = new Date().toISOString();
    const phone = normalizePhone(data.phone) ?? normalizePhone(data.contacts_raw);
    const status: NaryadStatus = data.executor_id ? 'assigned' : 'new';

    const naryad: Naryad = {
      id: this.nextId++,
      legacy_id: null,
      client_id: data.client_id ?? null,
      kkt_id: data.kkt_id ?? null,
      title: data.title,
      org_name: data.org_name ?? null,
      address: data.address ?? null,
      contacts_raw: data.contacts_raw ?? null,
      contact_name: data.contact_name ?? null,
      phone: phone,
      phone_extra: data.phone_extra ?? null,
      priority: data.priority,
      description: data.description ?? null,
      is_onsite: data.is_onsite,
      in_settlement: data.in_settlement,
      status,
      executor_id: data.executor_id ?? null,
      planned_date: data.planned_date ?? null,
      planned_time: data.planned_time ?? null,
      deadline_at: data.deadline_at ?? null,
      kkt_model: data.kkt_model ?? null,
      kkt_serial: data.kkt_serial ?? null,
      resolution: null,
      parts: null,
      price: null,
      cancel_reason: null,
      hold_reason: null,
      source: importBatchId ? 'import' : 'manual',
      import_batch_id: importBatchId ?? null,
      template_id: data.template_id ?? null,
      version: 1,
      created_by: actor.id,
      created_at: now,
      updated_at: now,
      done_at: null,
    };

    this.naryads.push(naryad);

    if (data.work_items.length) {
      await this.setWorkItems(naryad.id, data.work_items);
    }

    await this.addEvent({
      naryad_id: naryad.id,
      actor_type: actor.type,
      actor_id: actor.id,
      event_type: 'created',
      from_status: null,
      to_status: status,
      changes: null,
      comment: null,
    });

    return (await this.getById(naryad.id))!;
  }

  async update(id: number, data: UpdateNaryad, actor: Actor): Promise<NaryadDetail> {
    const n = this.naryads.find((r) => r.id === id);
    if (!n) throw new NaryadNotFoundError();
    if (n.version !== data.version) throw new VersionConflictError();
    if (n.executor_id != null && data.executor_id === null && needsExecutor(n.status) && n.status !== 'assigned') {
      throw new NaryadInputError('Нельзя снять исполнителя с наряда в этом статусе');
    }
    if (data.phone !== undefined) data = { ...data, phone: normalizePhone(data.phone) };

    const changes: Record<string, { old: unknown; new: unknown }> = {};
    const fields = [
      'title', 'org_name', 'address', 'contacts_raw', 'contact_name',
      'phone', 'phone_extra', 'priority', 'is_onsite', 'in_settlement',
      'planned_date', 'planned_time', 'deadline_at', 'kkt_model', 'kkt_serial',
      'client_id', 'kkt_id', 'executor_id',
    ] as const;

    const rec = n as unknown as Record<string, unknown>;
    for (const f of fields) {
      if (f in data && data[f] !== undefined && data[f] !== rec[f]) {
        changes[f] = { old: rec[f], new: data[f] };
        rec[f] = data[f];
      }
    }

    if ('description' in data && data.description !== undefined && data.description !== n.description) {
      changes['description'] = { old: '[изменено]', new: '[изменено]' };
      n.description = data.description ?? null;
    }

    if (data.executor_id && n.status === 'new') {
      changes['status'] = { old: 'new', new: 'assigned' };
      n.status = 'assigned';
    }
    if (!data.executor_id && data.executor_id !== undefined && n.status === 'assigned') {
      changes['status'] = { old: 'assigned', new: 'new' };
      n.status = 'new';
    }

    if (data.work_items) {
      const old = this.workItems.filter((item) => item.naryad_id === id)
        .map(({ work_type_id, qty }) => ({ work_type_id, qty }));
      if (old.length !== data.work_items.length || old.some((item, index) =>
        item.work_type_id !== data.work_items![index].work_type_id || item.qty !== data.work_items![index].qty)) {
        await this.setWorkItems(id, data.work_items);
        changes.work_items = { old, new: data.work_items };
      }
    }

    if (Object.keys(changes).length) {
      n.version++;
      n.updated_at = new Date().toISOString();
      await this.addEvent({
        naryad_id: id,
        actor_type: actor.type,
        actor_id: actor.id,
        event_type: 'updated',
        from_status: null,
        to_status: null,
        changes,
        comment: null,
      });
    }

    return (await this.getById(id))!;
  }

  async changeStatus(
    id: number,
    status: NaryadStatus,
    version: number,
    extra: { comment?: string | null; resolution?: string | null; cancel_reason?: string | null; hold_reason?: string | null },
    actor: Actor,
  ): Promise<NaryadDetail> {
    const n = this.naryads.find((r) => r.id === id);
    if (!n) throw new NaryadNotFoundError();
    if (n.version !== version) throw new VersionConflictError();
    if (!canTransition(n.status, status)) {
      throw new InvalidTransitionError(n.status, status);
    }

    if (actor.type === 'executor' && (n.executor_id !== actor.id || n.status === 'done')) {
      throw new NaryadInputError('Действие недоступно исполнителю');
    }
    if (needsExecutor(status) && n.executor_id == null) {
      throw new NaryadInputError('Сначала назначьте исполнителя');
    }

    if (status === 'done' && !extra.resolution?.trim()) throw new NaryadInputError('Поле «что сделано» обязательно');
    if (status === 'cancelled' && !extra.cancel_reason?.trim()) throw new NaryadInputError('Причина отмены обязательна');
    if (status === 'on_hold' && !extra.hold_reason?.trim()) throw new NaryadInputError('Причина откладывания обязательна');

    const fromStatus = n.status;
    if (fromStatus === 'done') n.done_at = null;
    n.status = status;
    if (status === 'new') n.executor_id = null;
    n.version++;
    n.updated_at = new Date().toISOString();

    if (status === 'done') {
      n.resolution = extra.resolution ?? null;
      n.done_at = new Date().toISOString();
    }
    if (status === 'cancelled') n.cancel_reason = extra.cancel_reason ?? null;
    if (status === 'on_hold') n.hold_reason = extra.hold_reason ?? null;

    await this.addEvent({
      naryad_id: id,
      actor_type: actor.type,
      actor_id: actor.id,
      event_type: 'status_change',
      from_status: fromStatus,
      to_status: status,
      changes: null,
      comment: extra.comment ?? null,
    });

    return (await this.getById(id))!;
  }

  async grabFromPool(id: number, executorId: number, actor: Actor = { type: 'executor', id: executorId }): Promise<NaryadDetail | null> {
    const n = this.naryads.find((r) => r.id === id && r.status === 'new' && r.executor_id === null);
    if (!n) return null;
    n.executor_id = executorId;
    n.status = 'accepted';
    n.version++;
    n.updated_at = new Date().toISOString();

    await this.addEvent({
      naryad_id: id,
      actor_type: actor.type,
      actor_id: actor.id,
      event_type: 'grabbed_from_pool',
      from_status: 'new',
      to_status: 'accepted',
      changes: { executor_id: { old: null, new: executorId } },
      comment: null,
    });

    return (await this.getById(id))!;
  }

  async setWorkItems(naryadId: number, items: WorkItemInput[]): Promise<NaryadWorkItem[]> {
    this.workItems = this.workItems.filter((wi) => wi.naryad_id !== naryadId);
    const created: NaryadWorkItem[] = items.map((item) => ({
      id: this.nextWiId++,
      naryad_id: naryadId,
      work_type_id: item.work_type_id,
      qty: item.qty,
      coefficient: 1,
    }));
    this.workItems.push(...created);
    return created;
  }

  async addEvent(event: Omit<NaryadEvent, 'id' | 'created_at'>): Promise<NaryadEvent> {
    const ev: NaryadEvent = { ...event, id: this.nextEvId++, created_at: new Date().toISOString() };
    this.events.push(ev);
    return ev;
  }

  async addPhoto(naryadId: number, filePath: string, executorId?: number | null, tgFileId?: string | null): Promise<NaryadPhoto> {
    const photo: NaryadPhoto = {
      id: this.nextPhId++,
      naryad_id: naryadId,
      executor_id: executorId ?? null,
      file_path: filePath,
      tg_file_id: tgFileId ?? null,
      created_at: new Date().toISOString(),
    };
    this.photos.push(photo);
    return photo;
  }

  private withItems(n: Naryad): NaryadWithItems {
    return { ...n, work_items: this.workItems.filter((wi) => wi.naryad_id === n.id) };
  }
}

