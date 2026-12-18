import { STATUS_LABELS } from '../../components/StatusBadge.js';
import type { FilterParams } from '../../hooks.js';

interface Props {
  fp: FilterParams;
  executors: any[];
  mine: boolean;
}

export function NaryadFilters({ fp, executors, mine }: Props) {
  const statuses = Object.entries(STATUS_LABELS)
    .filter(([status]) => !mine || status === 'accepted' || status === 'in_progress');
  return (
    <div className="filters">
      <select value={fp.get('status')} onChange={(e) => fp.set({ status: e.target.value, page: '1' })}>
        <option value="">Все статусы</option>
        {statuses.map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
      {!mine && <select value={fp.get('executor_id')} onChange={(e) => fp.set({ executor_id: e.target.value, page: '1' })}>
        <option value="">Все исполнители</option>
        {executors.map((e: any) => (
          <option key={e.id} value={e.id}>{e.full_name}</option>
        ))}
      </select>}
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
  );
}
