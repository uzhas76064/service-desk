import { useQuery } from '@tanstack/react-query';
import type { PortalDetail } from '@service-desk/shared';
import { call, ResponseError } from './api.js';
import { Thread } from './Thread.js';
import { endStaffSession, getStaffSessionVersion } from '../api.js';
export function StaffThread({ ticket }: { ticket: number }) {
  const path = '/api/portal-correspondence/' + ticket;
  const q = useQuery({
    queryKey: ['portal-conversation', ticket],
    queryFn: async () => {
      const version = getStaffSessionVersion();
      try {
        return await call<PortalDetail>(path);
      } catch (error) {
        if (error instanceof ResponseError && error.status === 401) endStaffSession(version);
        throw error;
      }
    },
    retry: false,
    refetchInterval: (q) => (q.state.data ? 10000 : false),
  });
  if (q.error instanceof ResponseError && q.error.status === 404) return null;
  if (q.error) return <p role="alert">Переписка с клиентом недоступна. {q.error.message}</p>;
  if (!q.data) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <Thread key={ticket} data={q.data} path={path} staff refresh={() => q.refetch()} />
      <p>Клиент увидит результат выполнения и причину отмены этого наряда.</p>
    </div>
  );
}
