import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useEffect } from 'react';
import { api } from '../api.js';
import { useFilterParams } from '../hooks.js';
import { useToast } from '../components/Toast.js';
import { StatusBadge, PriorityBadge, STATUS_LABELS } from '../components/StatusBadge.js';
import { formatDate } from '../utils.js';

type SortBy = 'id' | 'planned_date' | 'status' | 'org_name' | 'created_at';

export function NaryadList() {
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const fp = useFilterParams({ per_page: '50', page: '1', sort_by: 'planned_date', sort_dir: 'asc' });

  const params = fp.toRecord();
  const { data, isLoading, error } = useQuery({
    queryKey: ['naryads', params],
    queryFn: () => api.naryads.list(params),
  });

  const { data: executors } = useQuery({
    queryKey: ['executors'],
    queryFn: api.executors.list,
  });

  const { data: workTypes } = useQuery({
    queryKey: ['work-types'],
    queryFn: api.workTypes.list,
  });

  const assignMut = useMutation({
    mutationFn: ({ id, executor_id, version }: { id: number; executor_id: number | null; version: number }) =>
      api.naryads.update(id, { executor_id, version }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['naryads'] }); toast({ title: 'Исполнитель назначен', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); nav('/naryads/new'); }
      if (e.key === '/') { e.preventDefault(); document.querySelector<HTMLInputElement>('.search-input')?.focus(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nav]);

  const executorMap = new Map((executors || []).map((e: any) => [e.id, e.full_name]));
  const wtMap = new Map((workTypes || []).map((w: any) => [w.id, w.name]));

  const sortBy = fp.get('sort_by') as SortBy || 'planned_date';
  const sortDir = fp.get('sort_dir') || 'asc';
  function toggleSort(col: SortBy) {
    if (sortBy === col) {
      fp.set({ sort_dir: sortDir === 'asc' ? 'desc' : 'asc', page: '1' });
    } else {
      fp.set({ sort_by: col, sort_dir: 'asc', page: '1' });
    }
  }
  function SortIcon({ col }: { col: SortBy }) {
    const active = sortBy === col;
    return (
      <span className={`sort-icon${active ? ' sort-active' : ''}`}>
        <span className={`sort-asc${active && sortDir === 'asc' ? ' on' : ''}`} />
        <span className={`sort-desc${active && sortDir === 'desc' ? ' on' : ''}`} />
      </span>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  function groupLabel(date: string | null): string {
    if (!date) return 'Без даты';
    const d = date.includes('T') ? date.split('T')[0] : date;
    if (d === today) return 'Сегодня';
    if (d === tomorrow) return 'Завтра';
    if (d < today) return 'Просрочено';
    return 'Позже';
  }

  const rows = data?.data || [];
  const useGroups = sortBy === 'planned_date';
  const groups = new Map<string, any[]>();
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
      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Поиск по названию, организации, адресу, телефону..."
          value={fp.get('search')}
          onChange={(e) => fp.set({ search: e.target.value, page: '1' })}
        />
        <button className="btn btn-primary" onClick={() => nav('/naryads/new')}>
          + Новый наряд
        </button>
      </div>

      <div className="filters">
        <select value={fp.get('status')} onChange={(e) => fp.set({ status: e.target.value, page: '1' })}>
          <option value="">Все статусы</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select value={fp.get('executor_id')} onChange={(e) => fp.set({ executor_id: e.target.value, page: '1' })}>
          <option value="">Все исполнители</option>
          {(executors || []).map((e: any) => (
            <option key={e.id} value={e.id}>{e.full_name}</option>
          ))}
        </select>
        <select value={fp.get('is_onsite')} onChange={(e) => fp.set({ is_onsite: e.target.value, page: '1' })}>
          <option value="">Выезд/удалённо</option>
          <option value="true">Выезд</option>
          <option value="false">Удалённо</option>
        </select>
        <input type="date" value={fp.get('date_from')} onChange={(e) => fp.set({ date_from: e.target.value, page: '1' })} title="С даты" />
        <input type="date" value={fp.get('date_to')} onChange={(e) => fp.set({ date_to: e.target.value, page: '1' })} title="По дату" />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
          <input type="checkbox" checked={fp.get('overdue') === 'true'}
            onChange={(e) => fp.set({ overdue: e.target.checked ? 'true' : '', page: '1' })} />
          Просроченные
        </label>
      </div>

      {isLoading && <div className="loading">Загрузка...</div>}
      {error && <div className="error-msg">{(error as Error).message}</div>}

      {!isLoading && rows.length === 0 && <div className="empty">Нарядов не найдено</div>}

      {!isLoading && rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="sortable" style={{ width: '5%' }} onClick={() => toggleSort('id')}>№<SortIcon col="id" /></th>
                <th className="sortable" style={{ width: '22%' }} onClick={() => toggleSort('org_name')}>Организация<SortIcon col="org_name" /></th>
                <th style={{ width: '14%' }}>Адрес</th>
                <th className="sortable" style={{ width: '10%' }} onClick={() => toggleSort('planned_date')}>Дата<SortIcon col="planned_date" /></th>
                <th style={{ width: '6%' }}>Время</th>
                <th className="sortable" style={{ width: '10%' }} onClick={() => toggleSort('status')}>Статус<SortIcon col="status" /></th>
                <th style={{ width: '12%' }}>Исполнитель</th>
                <th style={{ width: '14%' }}>Виды работ</th>
                <th style={{ width: '5%' }}>Тип</th>
              </tr>
            </thead>
            <tbody>
              {[...groups.entries()].map(([label, items]) => (
                <GroupRows
                  key={label}
                  label={label}
                  items={items}
                  executorMap={executorMap}
                  executors={executors || []}
                  wtMap={wtMap}
                  onRowClick={(id) => nav(`/naryads/${id}`)}
                  onAssign={(id, eid, ver) => assignMut.mutate({ id, executor_id: eid, version: ver })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > data.per_page && (
        <div className="pagination">
          <span>Показано {rows.length} из {data.total}</span>
          <div className="btn-group">
            <button className="btn btn-sm" disabled={data.page <= 1}
              onClick={() => fp.set({ page: String(data.page - 1) })}>
              Назад
            </button>
            <button className="btn btn-sm" disabled={data.page * data.per_page >= data.total}
              onClick={() => fp.set({ page: String(data.page + 1) })}>
              Вперёд
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function GroupRows({ label, items, executorMap, executors, wtMap, onRowClick, onAssign }: {
  label: string;
  items: any[];
  executorMap: Map<number, string>;
  executors: any[];
  wtMap: Map<number, string>;
  onRowClick: (id: number) => void;
  onAssign: (id: number, eid: number | null, ver: number) => void;
}) {
  return (
    <>
      {label !== '__all__' && (
        <tr>
          <td colSpan={9} style={{
            background: 'linear-gradient(#f9e0c8, #f2c9a5)',
            fontWeight: 'bold', fontStyle: 'italic', fontSize: 12, color: '#7a3f14',
            padding: '4px 8px', borderBottom: '1px solid #c08b56',
          }}>
            {label} ({items.length})
          </td>
        </tr>
      )}
      {items.map((r) => (
        <tr key={r.id} onClick={() => onRowClick(r.id)}>
          <td><strong>{r.id}</strong></td>
          <td>
            <div style={{ fontWeight: 600 }}>{r.org_name || r.title}</div>
            {r.org_name && r.title !== r.org_name && (
              <div style={{ fontSize: 11, color: '#8a7a6a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.title}
              </div>
            )}
          </td>
          <td style={{ fontSize: 12 }}>{r.address || '—'}</td>
          <td>{formatDate(r.planned_date)}</td>
          <td>{r.planned_time?.slice(0, 5) || '—'}</td>
          <td>
            <StatusBadge status={r.status} />
            <PriorityBadge priority={r.priority} />
          </td>
          <td onClick={(e) => e.stopPropagation()}>
            <select
              style={{ fontSize: 12, padding: '2px 4px', border: '1px solid #dcb591', borderRadius: 3, width: '100%' }}
              value={r.executor_id || ''}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                onAssign(r.id, val, r.version);
              }}
            >
              <option value="">— не назначен —</option>
              {executors.map((ex: any) => (
                <option key={ex.id} value={ex.id}>{ex.full_name}</option>
              ))}
            </select>
          </td>
          <td style={{ fontSize: 11 }}>
            {r.work_items?.map((wi: any) => wtMap.get(wi.work_type_id) || `#${wi.work_type_id}`).join(', ') || '—'}
          </td>
          <td><span className={`onsite-tag ${r.is_onsite ? 'onsite-yes' : 'onsite-no'}`}>{r.is_onsite ? 'Выезд' : 'Удал.'}</span></td>
        </tr>
      ))}
    </>
  );
}
