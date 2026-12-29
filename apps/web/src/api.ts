import type {
  Organization, OrganizationAddress, SessionUser, NaryadDetail, NaryadWithItems,
  OrganizationInput, Kkt,
  PaginatedResult, CreateNaryad, UpdateNaryad, ChangeStatus, Executor,
  CreateExecutor, UpdateExecutor, WorkType, CreateWorkType, UpdateWorkType,
  ImportBatch, NaryadTemplate, CreateTemplate, UpdateTemplate, PublicExecutor,
} from '@service-desk/shared';

interface ImportPreview {
  headers: string[];
  preview: Record<string, string>[];
  suggestedMapping: Record<string, string>;
}

interface OrderNotification {
  id: number;
  naryad_id: number;
  kind: 'new' | 'assigned';
  is_read: number;
}

const BASE = '/api';
let sessionVersion = 0;

export function getStaffSessionVersion() {
  return sessionVersion;
}

export function endStaffSession(version: number) {
  if (version === sessionVersion) window.dispatchEvent(new Event('staff-session-ended'));
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const startedVersion = sessionVersion;
  const res = await fetch(BASE + url, {
    ...init,
    credentials: 'include',
    headers: init?.body instanceof FormData
      ? init.headers : { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (res.ok && (url === '/auth/login' || url === '/auth/logout')) sessionVersion++;
  if (res.status === 401 && url !== '/auth/login' && url !== '/auth/logout') {
    endStaffSession(startedVersion);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error || `Ошибка ${res.status}`);
  }
  return res.json();
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const api = {
  notifications: {
    list: () => request<{ items: OrderNotification[]; unread: number }>('/order-notifications'),
    read: (through: number) => request<{ ok: boolean }>('/order-notifications/read', {
      method: 'POST', body: JSON.stringify({ through }),
    }),
  },
  push: {
    config: () => request<{ publicKey: string | null }>('/push/config'),
    subscriptionStatus: (endpoint: string) => request<{ subscribed: boolean }>('/push/subscription/status', {
      method: 'POST', body: JSON.stringify({ endpoint }),
    }),
    subscribe: (data: PushSubscriptionJSON) =>
      request<{ ok: boolean }>('/push/subscription', { method: 'POST', body: JSON.stringify(data) }),
    unsubscribe: (endpoint: string) =>
      request<{ ok: boolean }>('/push/subscription', { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
  },
  organizations: {
    list: () => request<Organization[]>('/organizations'),
    create: (data: OrganizationInput) =>
      request<Organization>('/organizations', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: OrganizationInput) =>
      request<Organization>(`/organizations/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    addAddress: (id: number, address: string) =>
      request<OrganizationAddress>(`/organizations/${id}/addresses`, { method: 'POST', body: JSON.stringify({ address }) }),
  },
  kkts: {
    list: () => request<Kkt[]>('/kkts'),
    create: (name: string) => request<Kkt>('/kkts', { method: 'POST', body: JSON.stringify({ name }) }),
    update: (id: number, name: string) => request<Kkt>(`/kkts/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  },
  auth: {
    login: (data: { login: string; password: string }) =>
      request<SessionUser>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST', body: '{}' }),
    me: () => request<SessionUser>('/auth/me'),
  },
  naryads: {
    list: (params: Record<string, string>) =>
      request<PaginatedResult<NaryadWithItems>>('/naryads?' + new URLSearchParams(params)),
    get: (id: number) => request<NaryadDetail>(`/naryads/${id}`),
    create: (data: CreateNaryad) => request<NaryadDetail>('/naryads', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: UpdateNaryad) =>
      request<NaryadDetail>(`/naryads/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    changeStatus: (id: number, data: ChangeStatus) =>
      request<NaryadDetail>(`/naryads/${id}/status`, { method: 'POST', body: JSON.stringify(data) }),
    grab: (id: number, executor_id: number) =>
      request<NaryadDetail>(`/naryads/${id}/grab`, { method: 'POST', body: JSON.stringify({ executor_id }) }),
    grabSelf: (id: number) =>
      request<NaryadDetail>(`/naryads/${id}/grab-self`, { method: 'POST', body: '{}' }),
  },
  executors: {
    list: () => request<PublicExecutor[]>('/executors'),
    get: (id: number) => request<PublicExecutor>(`/executors/${id}`),
    create: (data: CreateExecutor) => request<Executor>('/executors', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: UpdateExecutor) =>
      request<Executor>(`/executors/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    invite: (id: number) =>
      request<{ token: string; expires: string; invite_url: string | null }>(`/executors/${id}/invite`, { method: 'POST', body: '{}' }),
    createAccount: (id: number, data: { login: string; password: string }) =>
      request<{ id: number; login: string }>(`/executors/${id}/account`, { method: 'POST', body: JSON.stringify(data) }),
    setStatus: (id: number, status: string) =>
      request<Executor>(`/executors/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  },
  workTypes: {
    list: () => request<WorkType[]>('/work-types'),
    create: (data: CreateWorkType) => request<WorkType>('/work-types', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: UpdateWorkType) =>
      request<WorkType>(`/work-types/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  },
  import: {
    parse: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return request<ImportPreview>('/import/parse', { method: 'POST', body: form });
    },
    run: (file: File, mapping: Record<string, string>) => {
      const form = new FormData();
      form.append('file', file);
      form.append('mapping', JSON.stringify(mapping));
      return request<ImportBatch>('/import/run', { method: 'POST', body: form });
    },
    batches: () => request<ImportBatch[]>('/import/batches'),
    batch: (id: number) => request<ImportBatch>(`/import/batches/${id}`),
  },
  templates: {
    list: () => request<NaryadTemplate[]>('/templates'),
    get: (id: number) => request<NaryadTemplate>(`/templates/${id}`),
    create: (data: CreateTemplate) => request<NaryadTemplate>('/templates', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: UpdateTemplate) =>
      request<NaryadTemplate>(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id: number) => request<{ ok: boolean }>(`/templates/${id}`, { method: 'DELETE' }),
  },
};
