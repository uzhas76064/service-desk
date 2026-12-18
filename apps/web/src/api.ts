import type { Organization, OrganizationAddress } from '@service-desk/shared';

interface OrderNotification {
  id: number;
  naryad_id: number;
  kind: 'new' | 'assigned';
  is_read: number;
}

const BASE = '/api';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + url, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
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
    create: (name: string) =>
      request<Organization>('/organizations', { method: 'POST', body: JSON.stringify({ name }) }),
    addAddress: (id: number, address: string) =>
      request<OrganizationAddress>(`/organizations/${id}/addresses`, { method: 'POST', body: JSON.stringify({ address }) }),
  },
  auth: {
    login: (data: { login: string; password: string }) =>
      request<any>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    logout: () => request<any>('/auth/logout', { method: 'POST', body: '{}' }),
    me: () => request<any>('/auth/me'),
  },
  naryads: {
    list: (params: Record<string, string>) =>
      request<any>('/naryads?' + new URLSearchParams(params)),
    get: (id: number) => request<any>(`/naryads/${id}`),
    create: (data: any) => request<any>('/naryads', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) =>
      request<any>(`/naryads/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    changeStatus: (id: number, data: any) =>
      request<any>(`/naryads/${id}/status`, { method: 'POST', body: JSON.stringify(data) }),
    grab: (id: number, executor_id: number) =>
      request<any>(`/naryads/${id}/grab`, { method: 'POST', body: JSON.stringify({ executor_id }) }),
    grabSelf: (id: number) =>
      request<any>(`/naryads/${id}/grab-self`, { method: 'POST', body: '{}' }),
  },
  executors: {
    list: () => request<any[]>('/executors'),
    get: (id: number) => request<any>(`/executors/${id}`),
    create: (data: any) => request<any>('/executors', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) =>
      request<any>(`/executors/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    invite: (id: number) =>
      request<any>(`/executors/${id}/invite`, { method: 'POST', body: '{}' }),
    createAccount: (id: number, data: { login: string; password: string }) =>
      request<{ id: number; login: string }>(`/executors/${id}/account`, { method: 'POST', body: JSON.stringify(data) }),
    setStatus: (id: number, status: string) =>
      request<any>(`/executors/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  },
  workTypes: {
    list: () => request<any[]>('/work-types'),
    create: (data: any) => request<any>('/work-types', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) =>
      request<any>(`/work-types/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  },
  import: {
    parse: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return fetch(BASE + '/import/parse', { method: 'POST', body: form, credentials: 'include' })
        .then((r) => { if (!r.ok) throw new ApiError(r.status, 'Ошибка разбора'); return r.json(); });
    },
    run: (file: File, mapping: Record<string, string>) => {
      const form = new FormData();
      form.append('file', file);
      form.append('mapping', JSON.stringify(mapping));
      return fetch(BASE + '/import/run', { method: 'POST', body: form, credentials: 'include' })
        .then((r) => { if (!r.ok) throw new ApiError(r.status, 'Ошибка импорта'); return r.json(); });
    },
    batches: () => request<any[]>('/import/batches'),
    batch: (id: number) => request<any>(`/import/batches/${id}`),
  },
  templates: {
    list: () => request<any[]>('/templates'),
    get: (id: number) => request<any>(`/templates/${id}`),
    create: (data: any) => request<any>('/templates', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: number, data: any) =>
      request<any>(`/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id: number) => request<any>(`/templates/${id}`, { method: 'DELETE' }),
  },
};
