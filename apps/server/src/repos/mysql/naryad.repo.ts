import type { Pool, PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type {
  Naryad, NaryadWithItems, NaryadDetail, NaryadEvent, NaryadWorkItem, NaryadPhoto,
  CreateNaryad, UpdateNaryad, NaryadStatus, WorkItemInput, PaginatedResult,
} from '@service-desk/shared';
import { calendarDate, canTransition, needsExecutor, normalizePhone } from '@service-desk/shared';
import type { INaryadRepo, Actor, NaryadListFilter } from '../interfaces.js';
import { VersionConflictError, InvalidTransitionError, NaryadInputError, NaryadNotFoundError } from '../errors.js';
import { enqueueOrderPush } from '../../push/queue.js';

export class MysqlNaryadRepo implements INaryadRepo {
  constructor(private pool: Pool) {}

  async list(filter: NaryadListFilter): Promise<PaginatedResult<NaryadWithItems>> {
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (filter.status) { where.push('n.status = ?'); params.push(filter.status); }
    if (filter.statuses?.length) {
      where.push(`n.status IN (${filter.statuses.map(() => '?').join(', ')})`);
      params.push(...filter.statuses);
    }
    if (filter.period) {
      where.push(`((n.planned_date >= ? AND n.planned_date < ?) OR
        (n.planned_date IS NULL AND n.created_at >= CAST(? AS DATETIME) AND n.created_at < CAST(? AS DATETIME)))`);
      const { from, to } = filter.period;
      params.push(from, to, `${from} 00:00:00+03:00`, `${to} 00:00:00+03:00`);
    }
    if (filter.executor_id) { where.push('n.executor_id = ?'); params.push(filter.executor_id); }
    if (filter.is_onsite !== undefined) { where.push('n.is_onsite = ?'); params.push(filter.is_onsite ? 1 : 0); }
    if (filter.date_from) { where.push('n.planned_date >= ?'); params.push(filter.date_from); }
    if (filter.date_to) { where.push('n.planned_date <= ?'); params.push(filter.date_to); }
    if (filter.overdue) {
      where.push("n.planned_date < ? AND n.status NOT IN ('done','cancelled')");
      params.push(calendarDate());
    }
    if (filter.search) {
      const phone = /^[+\d().\s-]+$/.test(filter.search) ? filter.search.replace(/\D/g, '') : '';
      const words = filter.search.match(/[\p{L}\p{N}]+/gu);
      if (phone.length >= 3) {
        const digits = phone.length === 11 && phone.startsWith('8') ? '7' + phone.slice(1) : phone;
        where.push("(n.phone LIKE ? OR n.phone_extra LIKE ? OR n.title LIKE ?)");
        params.push('%' + digits + '%', '%' + digits + '%', '%' + filter.search + '%');
      } else if (words) {
        where.push("MATCH(n.title, n.org_name, n.address, n.contacts_raw, n.description, n.resolution) AGAINST(? IN BOOLEAN MODE)");
        params.push(words.map((word) => '+' + word + '*').join(' '));
      } else {
        where.push('1=0');
      }
    }

    const whereClause = where.join(' AND ');

    const [[{ cnt }]] = await this.pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM naryads n WHERE ${whereClause}`, params,
    );
    const total = Number(cnt);

    const allowedSort: Record<string, string> = {
      id: 'n.id', planned_date: 'n.planned_date', status: 'n.status',
      org_name: 'n.org_name', created_at: 'n.created_at',
    };
    const sortCol = allowedSort[filter.sort_by] || 'n.planned_date';
    const sortDir = filter.sort_dir === 'desc' ? 'DESC' : 'ASC';
    const nullsLast = filter.sort_by === 'planned_date'
      ? `CASE WHEN ${sortCol} IS NULL THEN 1 ELSE 0 END, ` : '';

    const offset = (filter.page - 1) * filter.per_page;
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT n.* FROM naryads n WHERE ${whereClause}
       ORDER BY ${nullsLast}${sortCol} ${sortDir}, n.id DESC
       LIMIT ? OFFSET ?`,
      [...params, filter.per_page, offset],
    );

    const naryads = rows.map((r) => this.mapNaryad(r));
    const data = await this.withItemsBatch(naryads);
    return { data, total, page: filter.page, per_page: filter.per_page };
  }

  async getById(id: number, db: Pool | PoolConnection = this.pool): Promise<NaryadDetail | null> {
    const [rows] = await db.query<RowDataPacket[]>('SELECT * FROM naryads WHERE id = ?', [id]);
    if (!rows.length) return null;
    const n = this.mapNaryad(rows[0]);

    const [items] = await db.query<RowDataPacket[]>(
      'SELECT * FROM naryad_work_items WHERE naryad_id = ? ORDER BY id', [id],
    );
    const [events] = await db.query<RowDataPacket[]>(
      'SELECT * FROM naryad_events WHERE naryad_id = ? ORDER BY id', [id],
    );
    const [photos] = await db.query<RowDataPacket[]>(
      'SELECT * FROM naryad_photos WHERE naryad_id = ? ORDER BY id', [id],
    );

    return {
      ...n,
      work_items: items as NaryadWorkItem[],
      events: events.map(this.mapEvent),
      photos: photos as NaryadPhoto[],
    };
  }

  async create(data: CreateNaryad, actor: Actor, portalKey?: string, importBatchId?: number): Promise<NaryadDetail> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      const phone = normalizePhone(data.phone) ?? normalizePhone(data.contacts_raw);
      const status: NaryadStatus = data.executor_id ? 'assigned' : 'new';

      const [result] = await conn.query<ResultSetHeader>(
        `INSERT INTO naryads (title, org_name, address, contacts_raw, contact_name, phone, phone_extra,
         priority, description, is_onsite, in_settlement, status, executor_id,
         planned_date, planned_time, deadline_at, kkt_model, kkt_serial,
         client_id, kkt_id, template_id, source, import_batch_id, created_by${portalKey ? ', portal_key' : ''})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${portalKey ? ', ?' : ''})`,
        [
          data.title, data.org_name ?? null, data.address ?? null, data.contacts_raw ?? null,
          data.contact_name ?? null, phone, data.phone_extra ?? null,
          data.priority, data.description ?? null, data.is_onsite ? 1 : 0, data.in_settlement ? 1 : 0,
          status, data.executor_id ?? null,
          data.planned_date ?? null, data.planned_time ?? null, data.deadline_at ?? null,
          data.kkt_model ?? null, data.kkt_serial ?? null,
          data.client_id ?? null, data.kkt_id ?? null, data.template_id ?? null, importBatchId ? 'import' : 'manual',
          importBatchId ?? null, actor.id, ...(portalKey ? [portalKey] : []),
        ],
      );

      const naryadId = result.insertId;

      if (data.work_items.length) {
        await this.insertWorkItems(conn, naryadId, data.work_items);
      }

      await this.insertEvent(conn, {
        naryad_id: naryadId,
        actor_type: actor.type,
        actor_id: actor.id,
        event_type: 'created',
        from_status: null,
        to_status: status,
        changes: null,
        comment: null,
      });

      const detail = (await this.getById(naryadId, conn))!;
      await conn.commit();
      return detail;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  async update(id: number, data: UpdateNaryad, actor: Actor): Promise<NaryadDetail> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM naryads WHERE id = ? FOR UPDATE', [id],
      );
      if (!rows.length) throw new NaryadNotFoundError();
      const n = this.mapNaryad(rows[0]);
      if (n.version !== data.version) throw new VersionConflictError();
      if (n.executor_id != null && data.executor_id === null && needsExecutor(n.status) && n.status !== 'assigned') {
        throw new NaryadInputError('Нельзя снять исполнителя с наряда в этом статусе');
      }

      const changes: Record<string, { old: unknown; new: unknown }> = {};
      const sets: string[] = [];
      const vals: unknown[] = [];

      const fields = [
        'title', 'org_name', 'address', 'contacts_raw', 'contact_name',
        'phone_extra', 'priority', 'is_onsite', 'in_settlement',
        'planned_date', 'planned_time', 'deadline_at', 'kkt_model', 'kkt_serial',
        'client_id', 'kkt_id', 'executor_id',
      ] as const;

      for (const f of fields) {
        if (f in data && data[f] !== undefined) {
          const oldVal = n[f];
          const newVal = data[f] ?? null;
          if (oldVal !== newVal) {
            changes[f] = { old: oldVal, new: newVal };
            sets.push(`${f} = ?`);
            vals.push(newVal);
          }
        }
      }

      if ('phone' in data && data.phone !== undefined) {
        const normalized = normalizePhone(data.phone);
        if (normalized !== n.phone) {
          changes['phone'] = { old: n.phone, new: normalized };
          sets.push('phone = ?');
          vals.push(normalized);
        }
      }

      if ('description' in data && data.description !== undefined && data.description !== n.description) {
        changes['description'] = { old: '[изменено]', new: '[изменено]' };
        sets.push('description = ?');
        vals.push(data.description ?? null);
      }

      if (data.executor_id && n.status === 'new') {
        changes['status'] = { old: 'new', new: 'assigned' };
        sets.push("status = 'assigned'");
      }
      if (!data.executor_id && data.executor_id !== undefined && n.status === 'assigned') {
        changes['status'] = { old: 'assigned', new: 'new' };
        sets.push("status = 'new'");
      }

      if (data.work_items) {
        const [old] = await conn.query<RowDataPacket[]>(
          'SELECT work_type_id, qty FROM naryad_work_items WHERE naryad_id = ? ORDER BY id', [id],
        );
        if (old.length !== data.work_items.length || old.some((item, index) =>
          item.work_type_id !== data.work_items![index].work_type_id || item.qty !== data.work_items![index].qty)) {
          await conn.query('DELETE FROM naryad_work_items WHERE naryad_id = ?', [id]);
          await this.insertWorkItems(conn, id, data.work_items);
          changes.work_items = { old, new: data.work_items };
        }
      }

      if (Object.keys(changes).length) {
        sets.push('version = version + 1');
        await conn.query(`UPDATE naryads SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
        await this.insertEvent(conn, {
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

      const detail = (await this.getById(id, conn))!;
      await conn.commit();
      return detail;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  async changeStatus(
    id: number,
    status: NaryadStatus,
    version: number,
    extra: { comment?: string | null; resolution?: string | null; cancel_reason?: string | null; hold_reason?: string | null },
    actor: Actor,
  ): Promise<NaryadDetail> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM naryads WHERE id = ? FOR UPDATE', [id],
      );
      if (!rows.length) throw new NaryadNotFoundError();
      const n = rows[0];
      if (n.version !== version) throw new VersionConflictError();
      if (!canTransition(n.status as NaryadStatus, status)) {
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

      const sets = ['status = ?', 'version = version + 1'];
      const vals: unknown[] = [status];
      if (status === 'new') sets.push('executor_id = NULL');
      if (n.status === 'done') sets.push('done_at = NULL');

      if (status === 'done') {
        sets.push('resolution = ?', 'done_at = UTC_TIMESTAMP()');
        vals.push(extra.resolution);
      }
      if (status === 'cancelled') { sets.push('cancel_reason = ?'); vals.push(extra.cancel_reason); }
      if (status === 'on_hold') { sets.push('hold_reason = ?'); vals.push(extra.hold_reason); }

      vals.push(id);
      await conn.query(`UPDATE naryads SET ${sets.join(', ')} WHERE id = ?`, vals);

      await this.insertEvent(conn, {
        naryad_id: id,
        actor_type: actor.type,
        actor_id: actor.id,
        event_type: 'status_change',
        from_status: n.status,
        to_status: status,
        changes: status === 'new' && n.executor_id != null ? { executor_id: { old: n.executor_id, new: null } } : null,
        comment: extra.comment ?? null,
      });

      const detail = (await this.getById(id, conn))!;
      await conn.commit();
      return detail;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  async grabFromPool(id: number, executorId: number, actor: Actor = { type: 'executor', id: executorId }): Promise<NaryadDetail | null> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.execute<ResultSetHeader>(
        "UPDATE naryads SET executor_id = ?, status = 'accepted', version = version + 1 WHERE id = ? AND status = 'new' AND executor_id IS NULL",
        [executorId, id],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        return null;
      }
      await this.insertEvent(conn, {
        naryad_id: id,
        actor_type: actor.type,
        actor_id: actor.id,
        event_type: 'grabbed_from_pool',
        from_status: 'new',
        to_status: 'accepted',
        changes: { executor_id: { old: null, new: executorId } },
        comment: null,
      });
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
    return this.getById(id);
  }

  async setWorkItems(naryadId: number, items: WorkItemInput[]): Promise<NaryadWorkItem[]> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM naryad_work_items WHERE naryad_id = ?', [naryadId]);
      await this.insertWorkItems(conn, naryadId, items);
      await conn.commit();

      const [rows] = await this.pool.query<RowDataPacket[]>(
        'SELECT * FROM naryad_work_items WHERE naryad_id = ? ORDER BY id', [naryadId],
      );
      return rows as NaryadWorkItem[];
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  async addEvent(event: Omit<NaryadEvent, 'id' | 'created_at'>): Promise<NaryadEvent> {
    const [result] = await this.pool.query<ResultSetHeader>(
      `INSERT INTO naryad_events (naryad_id, actor_type, actor_id, event_type, from_status, to_status, changes, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [event.naryad_id, event.actor_type, event.actor_id, event.event_type,
       event.from_status, event.to_status, event.changes ? JSON.stringify(event.changes) : null, event.comment],
    );
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM naryad_events WHERE id = ?', [result.insertId]);
    return this.mapEvent(rows[0]);
  }

  async addPhoto(naryadId: number, filePath: string, executorId?: number | null, tgFileId?: string | null): Promise<NaryadPhoto> {
    const [result] = await this.pool.query<ResultSetHeader>(
      'INSERT INTO naryad_photos (naryad_id, executor_id, file_path, tg_file_id) VALUES (?, ?, ?, ?)',
      [naryadId, executorId ?? null, filePath, tgFileId ?? null],
    );
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM naryad_photos WHERE id = ?', [result.insertId]);
    return rows[0] as NaryadPhoto;
  }

  private async insertWorkItems(conn: PoolConnection, naryadId: number, items: WorkItemInput[]): Promise<void> {
    if (!items.length) return;
    const ids = [...new Set(items.map((item) => item.work_type_id))];
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT id, coefficient FROM work_types WHERE id IN (?)', [ids],
    );
    const coefficients = new Map(rows.map((row) => [row.id, Number(row.coefficient)]));
    await conn.query(
      'INSERT INTO naryad_work_items (naryad_id, work_type_id, qty, coefficient) VALUES ?',
      [items.map((item) => [naryadId, item.work_type_id, item.qty, coefficients.get(item.work_type_id) ?? 1])],
    );
  }

  private async insertEvent(conn: PoolConnection, event: Omit<NaryadEvent, 'id' | 'created_at'>): Promise<void> {
    await conn.query(
      `INSERT INTO naryad_events (naryad_id, actor_type, actor_id, event_type, from_status, to_status, changes, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [event.naryad_id, event.actor_type, event.actor_id, event.event_type,
       event.from_status, event.to_status, event.changes ? JSON.stringify(event.changes) : null, event.comment],
    );
    await enqueueOrderPush(conn, event);
  }

  private async withItemsBatch(naryads: Naryad[]): Promise<NaryadWithItems[]> {
    if (!naryads.length) return [];
    const ids = naryads.map((n) => n.id);
    const [items] = await this.pool.query<RowDataPacket[]>(
      `SELECT * FROM naryad_work_items WHERE naryad_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ids,
    );
    const itemsByNaryad = new Map<number, NaryadWorkItem[]>();
    for (const item of items) {
      const list = itemsByNaryad.get(item.naryad_id) || [];
      list.push(item as NaryadWorkItem);
      itemsByNaryad.set(item.naryad_id, list);
    }
    return naryads.map((n) => ({ ...n, work_items: itemsByNaryad.get(n.id) || [] }));
  }

  private mapNaryad(row: RowDataPacket): Naryad {
    const { portal_key, ...fields } = row;
    return {
      ...fields,
      from_portal: !!portal_key,
      is_onsite: !!row.is_onsite,
      in_settlement: !!row.in_settlement,
      planned_date: row.planned_date ?? null,
      planned_time: row.planned_time ?? null,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
      updated_at: row.updated_at?.toISOString?.() ?? row.updated_at,
      done_at: row.done_at?.toISOString?.() ?? row.done_at,
      deadline_at: row.deadline_at?.toISOString?.() ?? row.deadline_at,
    } as Naryad;
  }

  private mapEvent(row: RowDataPacket): NaryadEvent {
    return {
      ...row,
      changes: typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes,
      created_at: row.created_at?.toISOString?.() ?? row.created_at,
    } as NaryadEvent;
  }
}
