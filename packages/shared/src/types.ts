import type { NaryadStatus } from './statuses.js';

export interface User {
  id: number;
  login: string;
  password_hash: string;
  full_name: string;
  role: 'admin' | 'manager';
  executor_id?: number | null;
  active: boolean;
  created_at: string;
}

export type SessionUser = Pick<User, 'id' | 'login' | 'full_name' | 'role' | 'executor_id'>;

export interface Executor {
  id: number;
  legacy_id: number | null;
  full_name: string;
  phone: string | null;
  zone: string | null;
  telegram_id: number | null;
  telegram_name: string | null;
  status: 'invited' | 'pending' | 'active' | 'disabled';
  invite_token: string | null;
  invite_expires: string | null;
  created_at: string;
}

export interface Client {
  id: number;
  name: string;
  name_norm: string;
  inn: string | null;
  phone: string | null;
  contact_name: string | null;
  phone_extra: string | null;
  note: string | null;
  divizion_client_id: string | null;
  created_at: string;
}

export type PublicExecutor = Omit<Executor, 'invite_token'> & { has_web_account?: boolean };

export interface OrganizationAddress {
  id: number;
  address: string;
}

export interface Organization {
  id: number;
  name: string;
  inn: string | null;
  contact_name: string | null;
  phone: string | null;
  phone_extra: string | null;
  addresses: OrganizationAddress[];
}

export interface Kkt {
  id: number;
  name: string;
}

export interface WorkType {
  id: number;
  legacy_id: number | null;
  name: string;
  coefficient: number;
  sort: number;
  active: boolean;
}

export interface Naryad {
  from_portal?: boolean;
  id: number;
  legacy_id: number | null;
  client_id: number | null;
  kkt_id: number | null;
  title: string;
  org_name: string | null;
  address: string | null;
  contacts_raw: string | null;
  contact_name: string | null;
  phone: string | null;
  phone_extra: string | null;
  priority: 'normal' | 'urgent';
  description: string | null;
  is_onsite: boolean;
  in_settlement: boolean;
  status: NaryadStatus;
  executor_id: number | null;
  planned_date: string | null;
  planned_time: string | null;
  deadline_at: string | null;
  kkt_model: string | null;
  kkt_serial: string | null;
  resolution: string | null;
  parts: unknown | null;
  price: number | null;
  cancel_reason: string | null;
  hold_reason: string | null;
  source: 'manual' | 'import' | 'access' | 'copy';
  import_batch_id: number | null;
  template_id: number | null;
  version: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  done_at: string | null;
}

export interface NaryadWorkItem {
  id: number;
  naryad_id: number;
  work_type_id: number;
  qty: number;
  coefficient: number | string;
}

export interface NaryadEvent {
  actor_name?: string;
  id: number;
  naryad_id: number;
  actor_type: 'user' | 'executor' | 'system';
  actor_id: number | null;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  comment: string | null;
  created_at: string;
}

export interface NaryadPhoto {
  id: number;
  naryad_id: number;
  executor_id: number | null;
  file_path: string;
  tg_file_id: string | null;
  created_at: string;
}

export interface ImportBatch {
  id: number;
  filename: string;
  rows_total: number;
  rows_ok: number;
  rows_failed: number;
  mapping: Record<string, string> | null;
  errors: ImportRowError[];
  created_by: number | null;
  created_at: string;
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface NaryadTemplate {
  id: number;
  name: string;
  payload: Record<string, unknown>;
  created_by: number | null;
  created_at: string;
}

export interface NaryadWithItems extends Naryad {
  work_items: NaryadWorkItem[];
}

export interface NaryadDetail extends NaryadWithItems {
  events: NaryadEvent[];
  photos: NaryadPhoto[];
  executor?: Executor | null;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  per_page: number;
}
