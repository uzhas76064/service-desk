import type { ChangeStatus } from '@service-desk/shared';
import { useLocation, useParams, useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.js';
import { StatusBadge, PriorityBadge } from '../../components/StatusBadge.js';
import { NaryadInfo } from './NaryadInfo.js';
import { StatusActions } from './StatusActions.js';
import { StaffThread } from '../../portal/StaffThread.js';
import { useAuth } from '../../auth.js';

export function NaryadDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { state } = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();

  const { data: naryad, isLoading, error } = useQuery({
    queryKey: ['naryad', id],
    queryFn: () => api.naryads.get(Number(id)),
  });

  const { data: executors } = useQuery({ queryKey: ['executors'], queryFn: api.executors.list });
  const { data: workTypes } = useQuery({ queryKey: ['work-types'], queryFn: api.workTypes.list });

  const statusMut = useMutation({
    mutationFn: (data: ChangeStatus) => api.naryads.changeStatus(Number(id), data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['naryad', id] });
      qc.invalidateQueries({ queryKey: ['naryads'] });
      toast({ title: 'Статус изменён', type: 'success' });
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const claim = useMutation({
    mutationFn: () => api.naryads.grabSelf(Number(id)),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['naryad', id] }),
        qc.invalidateQueries({ queryKey: ['naryads'] }),
      ]);
      toast({ title: 'Наряд назначен вам', type: 'success' });
    },
    onError: async (failure: Error) => {
      await qc.invalidateQueries({ queryKey: ['naryad', id] });
      toast({ title: 'Не удалось взять наряд', message: failure.message, type: 'error' });
    },
  });

  if (isLoading) return <div className="loading">Загрузка...</div>;
  if (error) return <div className="error-msg">{(error as Error).message}</div>;
  if (!naryad) return <div className="empty">Наряд не найден</div>;

  const n = naryad;
  const executorMap = new Map((executors || []).map((e) => [e.id, e]));
  const wtMap = new Map((workTypes || []).map((w) => [w.id, w]));
  const executor = n.executor_id ? executorMap.get(n.executor_id) : null;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button className="btn btn-sm" onClick={() => nav(state?.list ?? (['done', 'cancelled'].includes(n.status) ? '/archive' : '/naryads'))}>← Назад</button>
        <h2 style={{ margin: 0, color: 'var(--st)' }}>Наряд №{n.id}</h2>
        <StatusBadge status={n.status} />
        <PriorityBadge priority={n.priority} />
        <div style={{ flex: 1 }} />
        <button className="btn" onClick={() => nav(`/naryads/${n.id}/edit`)}>Редактировать</button>
        {user?.executor_id == null && (
          <button className="btn" onClick={() => nav(`/naryads/new?copy=${n.id}`)}>Создать такой же</button>
        )}
      </div>

      <div className="naryad-detail-grid">
        <NaryadInfo naryad={n} executor={executor} wtMap={wtMap} actorName={(event) => {
          if (event.actor_name) return event.actor_name;
          if (event.actor_type === 'executor') return executorMap.get(event.actor_id!)?.full_name ?? `Исполнитель №${event.actor_id}`;
          if (event.actor_type === 'user') return event.actor_id === user?.id ? user?.full_name : `Пользователь панели №${event.actor_id}`;
          return 'Система';
        }} />
        <div>
          {user?.executor_id != null && n.status === 'new' && n.executor_id == null && (
            <button type="button" className="btn btn-primary" disabled={claim.isPending || statusMut.isPending}
              onClick={() => claim.mutate()} style={{ marginBottom: 8 }}>
              Назначить себе
            </button>
          )}
          <StatusActions naryad={n} executorName={executor?.full_name} onStatusChange={(p) => statusMut.mutate(p)} isPending={statusMut.isPending} />
        </div>
      </div>
      {n.from_portal && <StaffThread ticket={n.id} />}
    </div>
  );
}
