import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { useEffect, useState } from 'react';
import { calendarDate, type NaryadWithItems } from '@service-desk/shared';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';
import { useFilterParams } from '../../hooks.js';
import { useToast } from '../../components/Toast.js';
import { formatDate } from '../../utils.js';
import { NaryadFilters } from './NaryadFilters.js';
import { NaryadTable } from './NaryadTable.js';

type SortBy = 'id' | 'planned_date' | 'status' | 'org_name' | 'created_at';

export function NaryadList({ mine = false, archive = false }: { mine?: boolean; archive?: boolean }) {
  const { user } = useAuth();
  const canCreate = user?.executor_id == null;
  const nav = useNavigate();
  const { pathname, search } = useLocation();
  const toast = useToast();
  const qc = useQueryClient();
  const fp = useFilterParams(
    { per_page: '50', page: '1', sort_by: archive ? 'id' : 'planned_date', sort_dir: 'desc' },
    user ? `naryad-filters:${user.id}:${pathname}` : undefined,
  );

  const searchText = fp.get('search');
  const [querySearch, setQuerySearch] = useState(searchText);
  useEffect(() => {
    const timer = setTimeout(() => setQuerySearch(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const params = { ...fp.toRecord(), search: querySearch, scope: archive ? 'archive' : mine ? 'mine' : 'active' };
  const { data, isLoading, error } = useQuery({
    queryKey: ['naryads', params],
    queryFn: () => api.naryads.list(params),
    enabled: querySearch === searchText,
    refetchOnWindowFocus: !archive,
    refetchOnReconnect: !archive,
    gcTime: archive ? 0 : 5 * 60_000,
  });

  const { data: executors } = useQuery({ queryKey: ['executors'], queryFn: api.executors.list });
  const { data: workTypes } = useQuery({ queryKey: ['work-types'], queryFn: api.workTypes.list });

  const assignMut = useMutation({
    mutationFn: ({ id, executor_id, version }: { id: number; executor_id: number | null; version: number }) =>
      api.naryads.update(id, { executor_id, version }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['naryads'] }); toast({ title: 'Исполнитель назначен', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (canCreate && !mine && !archive && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); nav('/naryads/new'); }
      if (e.key === '/') { e.preventDefault(); document.querySelector<HTMLInputElement>('.search-input')?.focus(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [canCreate, mine, archive, nav]);

  const executorMap = new Map((executors || []).map((e) => [e.id, e.full_name]));
  const wtMap = new Map((workTypes || []).map((w) => [w.id, w.name]));

  const sortBy = fp.get('sort_by') as SortBy || 'planned_date';
  const sortDir = fp.get('sort_dir') || 'desc';

  function toggleSort(col: SortBy) {
    if (sortBy === col) {
      fp.set({ sort_dir: sortDir === 'asc' ? 'desc' : 'asc', page: '1' });
    } else {
      fp.set({ sort_by: col, sort_dir: col === 'planned_date' || col === 'created_at' ? 'desc' : 'asc', page: '1' });
    }
  }

  const now = new Date();
  const today = calendarDate(now);
  const tomorrow = calendarDate(now, 1);

  function groupLabel(date: string | null): string {
    if (!date) return 'Без даты';
    const d = date.includes('T') ? date.split('T')[0] : date;
    if (d === today) return 'Сегодня';
    if (d === tomorrow) return 'Завтра';
    if (d < today) return 'Просрочено';
    return formatDate(d);
  }

  const rows = data?.data || [];
  const useGroups = !archive && sortBy === 'planned_date';
  const groups = new Map<string, NaryadWithItems[]>();
  if (useGroups) {
    for (const r of rows) {
      const label = groupLabel(r.planned_date);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(r);
    }
  } else {
    groups.set('__all__', rows);
  }

  return (
    <div>
      <h2>{archive ? 'Архив нарядов' : mine ? 'Мои наряды' : 'Все наряды'}</h2>
      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Поиск по названию, организации, адресу, телефону..."
          value={fp.get('search')}
          onChange={(e) => fp.set({ search: e.target.value, page: '1' })}
        />
        {canCreate && !mine && !archive && (
          <button className="btn btn-primary" onClick={() => nav('/naryads/new')}>+ Новый наряд</button>
        )}
      </div>

      <NaryadFilters fp={fp} executors={executors || []} mine={mine} archive={archive} />

      {isLoading && <div className="loading">Загрузка...</div>}
      {error && <div className="error-msg">{(error as Error).message}</div>}
      {!isLoading && !error && rows.length === 0 && (
        <div className="empty">{mine ? 'Принятых или находящихся в работе нарядов нет' : 'Нарядов не найдено'}</div>
      )}

      {!isLoading && rows.length > 0 && (
        <NaryadTable
          groups={groups}
          executorMap={executorMap}
          executors={executors || []}
          wtMap={wtMap}
          sortBy={sortBy}
          sortDir={sortDir}
          onToggleSort={toggleSort}
          onRowClick={(id) => nav(`/naryads/${id}`, { state: { list: pathname + search } })}
          onAssign={(id, eid, ver) => assignMut.mutate({ id, executor_id: eid, version: ver })}
          readOnly={archive}
        />
      )}

      {data && data.total > data.per_page && (
        <div className="pagination">
          <span>Показано {rows.length} из {data.total}</span>
          <div className="btn-group">
            <button className="btn btn-sm" disabled={data.page <= 1}
              onClick={() => fp.set({ page: String(data.page - 1) })}>Назад</button>
            <button className="btn btn-sm" disabled={data.page * data.per_page >= data.total}
              onClick={() => fp.set({ page: String(data.page + 1) })}>Вперёд</button>
          </div>
        </div>
      )}
    </div>
  );
}
