import type { Pool, PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type {
  NaryadStatus,
  Draft,
  EntryKind,
  PortalDetail,
  PortalEntry,
  PortalFile,
  PortalStatus,
  PortalSummary,
  Profile,
} from '@service-desk/shared';

export type Db = Pool | PoolConnection;
export async function rows<T>(db: Db, sql: string, values: unknown[] = []): Promise<T[]> {
  const [result] = await db.query<RowDataPacket[]>(sql, values);
  return result as T[];
}
export async function write(db: Db, sql: string, values: unknown[] = []) {
  const [result] = await db.query<ResultSetHeader>(sql, values);
  return result;
}
export async function transaction<T>(pool: Pool, action: (conn: PoolConnection) => Promise<T>) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await action(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
export class PortalError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}
export interface RequestRow {
  id: string;
  owner: number;
  status: PortalStatus;
  profile: Profile;
  draft: Draft;
  callback: number;
  version: number;
  waiting: number;
  number: string | null;
  ticket: number | null;
  cursor_id: number;
  created: Date;
  updated: Date;
  deadline: Date | null;
  completed: Date | null;
  result: string | null;
  unread?: number;
  desk_version: number;
  desk_status: NaryadStatus | null;
  engineer: string | null;
}
export async function requestRow(
  db: Db,
  key: { id: string; owner: number } | { ticket: number },
  lock = false,
) {
  const condition = 'ticket' in key ? 'ticket=?' : 'id=? AND owner=?';
  const params = 'ticket' in key ? [key.ticket] : [key.id, key.owner];
  const [row] = await rows<RequestRow>(
    db,
    'SELECT * FROM portal_requests WHERE ' + condition + (lock ? ' FOR UPDATE' : ''),
    params,
  );
  if (!row) throw new PortalError(404, 'Заявка не найдена');
  return row;
}
export function summary(row: RequestRow): PortalSummary {
  return {
    equipment: row.profile.equipment.find((k) => k.id === row.draft.equipment)?.model ?? null,
    engineer: row.engineer,
    id: row.id,
    number: row.number,
    status: row.status,
    type: row.callback ? 'Обратный звонок' : row.draft.type,
    problem: row.draft.problem,
    priority: row.draft.priority,
    created: row.created.toISOString(),
    updated: row.updated.toISOString(),
    deadline: row.deadline?.toISOString() ?? null,
    unread: !!row.unread,
  };
}
export async function detail(db: Db, row: RequestRow): Promise<PortalDetail> {
  const entries = await rows<PortalEntry & { created: Date }>(
    db,
    'SELECT id,kind,body AS text,created,unread FROM portal_entries WHERE request_id=? ORDER BY id',
    [row.id],
  );
  const files = await rows<PortalFile>(
    db,
    'SELECT id,name,OCTET_LENGTH(content) AS size FROM portal_files WHERE request_id=? ORDER BY id',
    [row.id],
  );
  const [job] = await rows<{ failed: number }>(
    db,
    'SELECT due IS NULL AS failed FROM portal_jobs WHERE request_id=?',
    [row.id],
  );
  return {
    ...summary(row),
    unread: entries.some((e) => !!e.unread),
    draft: row.draft,
    profile: row.profile,
    files,
    entries: entries.map((e) => ({ ...e, created: e.created.toISOString(), unread: !!e.unread })),
    version: row.version,
    engineer: row.engineer,
    completed: row.completed?.toISOString() ?? null,
    result: row.result,
    deliveryHelp: !!job?.failed,
  };
}
export function entry(
  db: Db,
  id: string,
  kind: EntryKind,
  body: string,
  unread: boolean,
  time = new Date(),
) {
  return write(
    db,
    'INSERT INTO portal_entries(request_id,kind,body,unread,created) VALUES(?,?,?,?,?)',
    [id, kind, body, unread, time],
  );
}
export const terminal = (status: PortalStatus) => status === 'done' || status === 'cancelled';
