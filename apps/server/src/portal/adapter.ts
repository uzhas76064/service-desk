import type { Pool } from 'mysql2/promise';
import { createNaryadSchema, type NaryadStatus, type PortalStatus } from '@service-desk/shared';
import { NaryadService } from '../services/naryad.service.js';
import { InvalidTransitionError } from '../repos/errors.js';
import { rows, type RequestRow } from './store.js';

export const publicStatus: Record<NaryadStatus, PortalStatus> = {
  new: 'registered',
  assigned: 'working',
  accepted: 'working',
  in_progress: 'working',
  on_hold: 'working',
  done: 'done',
  cancelled: 'cancelled',
};
export interface DeskSnapshot {
  cursor?: number;
  version: number;
  engineer: string | null;
  status: NaryadStatus;
  result: string | null;
  completed: Date | null;
  events: { id: number; status: NaryadStatus; at: Date }[];
}
export interface DeskAdapter {
  register(request: RequestRow): Promise<{ id: number; number: string }>;
  snapshot(id: number, after: number): Promise<DeskSnapshot>;
  cancel(id: number): Promise<void>;
}
export class PermanentFailure extends Error {}
export class LocalDesk implements DeskAdapter {
  constructor(
    private pool: Pool,
    private service: NaryadService,
  ) {}
  async register(r: RequestRow) {
    const find = async () =>
      (
        await rows<{ id: number }>(this.pool, 'SELECT id FROM naryads WHERE portal_key=?', [r.id])
      )[0]?.id;
    let id = await find();
    if (!id) {
      const equipment = r.profile.equipment.find((e) => e.id === r.draft.equipment);
      const data = createNaryadSchema.parse({
        title: r.callback ? 'Обратный звонок' : r.draft.type,
        description: r.draft.problem,
        org_name: r.profile.organization,
        address: r.profile.address,
        phone: r.profile.phone,
        contact_name: r.profile.contact,
        priority: r.draft.priority,
        kkt_model: equipment?.model,
        kkt_serial: equipment?.serial,
        deadline_at: r.deadline?.toISOString().slice(0, 19).replace('T', ' '),
      });
      try {
        id = (await this.service.create(data, { type: 'system', id: null }, r.id)).id;
      } catch (error) {
        if ((error as { code?: string }).code !== 'ER_DUP_ENTRY') throw error;
        id = await find();
        if (!id) throw error;
      }
    }
    return { id, number: 'ЗК-' + id };
  }
  async snapshot(id: number, after: number): Promise<DeskSnapshot> {
    // One statement gives the order and its history the same consistent read.
    const data = await rows<{
      version: number;
      engineer: string | null;
      status: NaryadStatus;
      result: string | null;
      completed: Date | null;
      last_event_id: number | string;
      event_id: number | null;
      next_status: NaryadStatus | null;
      at: Date;
    }>(
      this.pool,
      `
      SELECT n.version,x.full_name AS engineer,n.status, CASE WHEN n.status='done' THEN n.resolution WHEN n.status='cancelled' THEN n.cancel_reason END AS result,
      CASE WHEN n.status='done' THEN n.done_at WHEN n.status='cancelled' THEN n.updated_at END AS completed,
      recent.last_event_id, e.id AS event_id, COALESCE(e.to_status,JSON_UNQUOTE(JSON_EXTRACT(e.changes,'$.status.new'))) AS next_status,e.created_at AS at FROM naryads n
      LEFT JOIN executors x ON x.id=n.executor_id
      CROSS JOIN (SELECT COALESCE(MAX(id),0) AS last_event_id FROM naryad_events WHERE naryad_id=?) recent
      LEFT JOIN naryad_events e ON e.naryad_id=n.id AND e.id>? AND (e.to_status IS NOT NULL OR JSON_EXTRACT(e.changes,'$.status.new') IS NOT NULL)
      WHERE n.id=? ORDER BY e.id`,
      [id, after, id],
    );
    if (!data.length) throw new PermanentFailure('ticket_missing');
    return {
      cursor: Number(data[0].last_event_id),
      version: data[0].version,
      engineer: data[0].engineer,
      status: data[0].status,
      result: data[0].result,
      completed: data[0].completed,
      events: data.flatMap((e) =>
        e.event_id && e.next_status ? [{ id: e.event_id, status: e.next_status, at: e.at }] : [],
      ),
    };
  }
  async cancel(id: number) {
    const n = await this.service.getById(id);
    if (!n) throw new PermanentFailure('ticket_missing');
    if (n.status === 'cancelled' || n.status === 'done') return;
    try {
      await this.service.changeStatus(
        id,
        { status: 'cancelled', version: n.version, cancel_reason: 'По просьбе клиента' },
        { type: 'system', id: null },
      );
    } catch (e) {
      if (!(e instanceof InvalidTransitionError)) throw e;
    }
  }
}

// Uses an isolated development database. The usual employee UI drives replies and transitions.
export class DemoDesk implements DeskAdapter {
  constructor(
    private desk: DeskAdapter,
    private fault: () => string | undefined,
  ) {
    if (process.env.NODE_ENV === 'production')
      throw new Error('Демо-адаптер запрещён в production');
  }
  private available() {
    if (this.fault() === 'offline') throw new Error('offline');
  }
  async register(r: RequestRow) {
    this.available();
    const link = await this.desk.register(r);
    if (this.fault() === 'lost-response') throw new Error('response_lost');
    return link;
  }
  async snapshot(id: number, after: number) {
    this.available();
    return this.desk.snapshot(id, after);
  }
  async cancel(id: number) {
    this.available();
    return this.desk.cancel(id);
  }
}
