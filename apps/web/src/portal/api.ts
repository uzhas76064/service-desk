import type { PortalDetail, PortalSummary, Profile } from '@service-desk/shared';

export interface PortalNotification {
  id: number;
  requestId: string;
  text: string;
  created: string;
}
export class ResponseError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(method === 'GET' ? {} : { 'X-Portal-Action': '1' }),
      ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const value = await response.json().catch(() => ({}));
    if (response.status === 401 && path.startsWith('/api/portal/') && !path.endsWith('/login'))
      window.dispatchEvent(new Event('portal-session-ended'));
    throw new ResponseError(response.status, value.error ?? 'Сервис временно недоступен');
  }
  return response.json();
}
export const endpoint = '/api/portal';
export const requests = endpoint + '/requests';
export const loadProfile = () => call<Profile>(endpoint + '/profile');
export const loadList = () => call<PortalSummary[]>(requests);
export const loadNotifications = () => call<PortalNotification[]>(endpoint + '/notifications');
export const loadDetail = (id: string) => call<PortalDetail>(requests + '/' + id);
export function upload(path: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return call(path + '/files', 'POST', form);
}
export const date = (iso: string) =>
  new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(iso))
    .replace(',', '');
