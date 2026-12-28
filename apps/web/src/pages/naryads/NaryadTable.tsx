import type { NaryadWithItems, PublicExecutor } from '@service-desk/shared';
import { StatusBadge, PriorityBadge } from '../../components/StatusBadge.js';
import { formatDate } from '../../utils.js';

type SortBy = 'id' | 'planned_date' | 'status' | 'org_name' | 'created_at';

interface TableProps {
  groups: Map<string, NaryadWithItems[]>;
  executorMap: Map<number, string>;
  executors: PublicExecutor[];
  wtMap: Map<number, string>;
  sortBy: SortBy;
  sortDir: string;
  onToggleSort: (col: SortBy) => void;
  onRowClick: (id: number) => void;
  onAssign: (id: number, eid: number | null, ver: number) => void;
  readOnly?: boolean;
}

function SortIcon({ col, sortBy, sortDir }: { col: SortBy; sortBy: SortBy; sortDir: string }) {
  const active = sortBy === col;
  return (
    <span className={`sort-icon${active ? ' sort-active' : ''}`}>
      <span className={`sort-asc${active && sortDir === 'asc' ? ' on' : ''}`} />
      <span className={`sort-desc${active && sortDir === 'desc' ? ' on' : ''}`} />
    </span>
  );
}

export function NaryadTable({ groups, executorMap, executors, wtMap, sortBy, sortDir, onToggleSort, onRowClick, onAssign, readOnly = false }: TableProps) {
  return (
    <div className="table-wrap naryad-table">
      <div className="naryad-mobile-sort">
        <label>Сортировка <select value={sortBy} onChange={(event) => onToggleSort(event.target.value as SortBy)}>
          <option value="id">Номер</option>
          <option value="org_name">Организация</option>
          <option value="planned_date">Дата</option>
          <option value="status">Статус</option>
          {sortBy === 'created_at' && <option value="created_at">Создание</option>}
        </select></label>
        <button className="btn btn-sm" onClick={() => onToggleSort(sortBy)}>
          {sortDir === 'asc' ? 'По возрастанию' : 'По убыванию'}
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th className="sortable" style={{ width: '5%' }} onClick={() => onToggleSort('id')}>№<SortIcon col="id" sortBy={sortBy} sortDir={sortDir} /></th>
            <th className="sortable" style={{ width: '22%' }} onClick={() => onToggleSort('org_name')}>Организация<SortIcon col="org_name" sortBy={sortBy} sortDir={sortDir} /></th>
            <th style={{ width: '14%' }}>Адрес</th>
            <th className="sortable" style={{ width: '10%' }} onClick={() => onToggleSort('planned_date')}>Дата<SortIcon col="planned_date" sortBy={sortBy} sortDir={sortDir} /></th>
            <th style={{ width: '6%' }}>Время</th>
            <th className="sortable" style={{ width: '10%' }} onClick={() => onToggleSort('status')}>Статус<SortIcon col="status" sortBy={sortBy} sortDir={sortDir} /></th>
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
              executors={executors}
              executorMap={executorMap}
              readOnly={readOnly}
              wtMap={wtMap}
              onRowClick={onRowClick}
              onAssign={onAssign}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroupRows({ label, items, executors, executorMap, readOnly, wtMap, onRowClick, onAssign }: {
  label: string;
  items: NaryadWithItems[];
  executors: PublicExecutor[];
  executorMap: Map<number, string>;
  readOnly: boolean;
  wtMap: Map<number, string>;
  onRowClick: (id: number) => void;
  onAssign: (id: number, eid: number | null, ver: number) => void;
}) {
  return (
    <>
      {label !== '__all__' && (
        <tr className="naryad-group-row">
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
        <tr className="naryad-order-row" key={r.id} onClick={() => onRowClick(r.id)}>
          <td><button type="button" className="btn btn-sm naryad-id" onClick={(event) => {
            event.stopPropagation();
            onRowClick(r.id);
          }} aria-label={`Открыть наряд №${r.id}`}>№{r.id}</button></td>
          <td className="naryad-table-title">
            <div style={{ fontWeight: 600 }}>{r.org_name || r.title}</div>
            {r.org_name && r.title !== r.org_name && (
              <div style={{ fontSize: 11, color: '#8a7a6a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.title}
              </div>
            )}
          </td>
          <td data-label="Адрес" style={{ fontSize: 12 }}>{r.address || '—'}</td>
          <td data-label="Дата"><strong>{formatDate(r.planned_date)}</strong></td>
          <td data-label="Время"><strong>{r.planned_time?.slice(0, 5) || '—'}</strong></td>
          <td>
            <StatusBadge status={r.status} />
            <PriorityBadge priority={r.priority} />
          </td>
          <td data-label="Исполнитель" onClick={(e) => e.stopPropagation()}>
            {readOnly ? (executorMap.get(r.executor_id ?? 0) || '—') : <select
              aria-label={`Исполнитель наряда №${r.id}`}
              style={{ fontSize: 12, padding: '2px 4px', border: '1px solid #dcb591', borderRadius: 3, width: '100%' }}
              value={r.executor_id || ''}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : null;
                onAssign(r.id, val, r.version);
              }}
            >
              <option value="">— не назначен —</option>
              {executors.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.full_name}</option>
              ))}
            </select>}
          </td>
          <td data-label="Виды работ" style={{ fontSize: 12 }}>
            {r.work_items?.map((wi) => wtMap.get(wi.work_type_id) || `#${wi.work_type_id}`).join(', ') || '—'}
          </td>
          <td><span className={`onsite-tag ${r.is_onsite ? 'onsite-yes' : 'onsite-no'}`}>{r.is_onsite ? 'Выезд' : 'Удал.'}</span></td>
        </tr>
      ))}
    </>
  );
}
