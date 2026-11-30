import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { statusLabels, type PortalSummary, type PortalStatus } from '@service-desk/shared';
import { date, call, endpoint, loadList } from './api.js';
export const closed = (s: PortalStatus) => s === 'done' || s === 'cancelled';
export function Badge({ status }: { status: PortalStatus }) {
  const style = {
    draft: 'b-cancel',
    pending: 'b-new',
    registered: 'b-new',
    working: 'b-progress',
    question: 'b-err',
    done: 'b-done',
    cancelled: 'b-cancel',
  }[status];
  return <span className={'b ' + style}>{statusLabels[status]}</span>;
}
export function RequestRows({ items }: { items: PortalSummary[] }) {
  return (
    <div className="cards">
      {items.map((r) => (
        <Link className="rc request-row" key={r.id} to={'/requests/' + r.id}>
          <div className="t">
            <b>{r.number ?? (r.status === 'draft' ? 'Черновик' : 'Ожидает номера')}</b>
            <Badge status={r.status} />
            {r.priority === 'urgent' && <span className="b b-err">Аварийная</span>}
            {r.deadline && !closed(r.status) && new Date(r.deadline) < new Date() && (
              <span className="b b-err">Просрочена</span>
            )}
            {r.unread && <span className="b b-accepted">Новое сообщение</span>}
            <span className="s">{r.problem || 'Описание не заполнено'}</span>
          </div>
          <div className="m">
            <span>{r.type || 'Тип работ не выбран'}</span>
            <span>{r.equipment || '—'}</span>
            <span>{date(r.created)}</span>
            <span>{r.engineer || 'инженер не назначен'}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}
export function Overview({ home = false }: { home?: boolean }) {
  const list = useQuery({ queryKey: ['requests'], queryFn: loadList, refetchInterval: 10000 });
  const [search, setSearch] = useState(''),
    [tab, setTab] = useState('active'),
    [filter, setFilter] = useState('all'),
    [order, setOrder] = useState('new');
  if (list.isPending) return <div className="ph">Загружаем заявки…</div>;
  if (list.error) return <p role="alert">{list.error.message}</p>;
  const items = list.data,
    active = items.filter((r) => !closed(r.status) && r.status !== 'draft');
  const filtered = items
    .filter(
      (r) =>
        (tab === 'all' ||
          (tab === 'active' && active.includes(r)) ||
          (tab === 'done' && closed(r.status)) ||
          (tab === 'draft' && r.status === 'draft') ||
          (tab === 'question' && r.status === 'question')) &&
        (filter === 'all' || r.status === filter) &&
        [r.number, r.type, r.problem]
          .join(' ')
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      order === 'old'
        ? a.created.localeCompare(b.created)
        : order === 'updated'
          ? b.updated.localeCompare(a.updated)
          : b.created.localeCompare(a.created),
    );
  return (
    <>
      <div className="kpi">
        <div>
          <b>{active.length}</b>
          <span>Активных</span>
        </div>
        <div>
          <b>{active.filter((r) => r.priority === 'urgent').length}</b>
          <span>Аварийных</span>
        </div>
        <div>
          <b>{items.filter((r) => r.status === 'done').length}</b>
          <span>Выполнено</span>
        </div>
        <div>
          <b>{active.filter((r) => r.deadline && new Date(r.deadline) < new Date()).length}</b>
          <span>Просрочено</span>
        </div>
      </div>
      <div className="row request-tabs">
        {[
          ['active', 'Активные'],
          ['done', 'Завершённые'],
          ['all', 'Все'],
          ...(items.some((r) => r.status === 'draft') ? [['draft', 'Черновики']] : []),
          ...(items.some((r) => r.status === 'question') ? [['question', 'Требуют ответа']] : []),
        ].map(([value, label]) => (
          <button
            key={value}
            className={'btn btn-sm ' + (tab === value ? 'btn-p' : '')}
            onClick={() => {
              setTab(value);
              setSearch('');
            }}
          >
            {label}
          </button>
        ))}
        <Link className="btn btn-sm btn-p new-request" to="/new">
          + Заявка
        </Link>
      </div>
      <div className="fl">
        <input
          aria-label="Поиск заявок"
          placeholder="Поиск: номер, тип, описание…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {!home && (
        <div className="list-options">
          <label>
            Статус
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Все статусы</option>
              {Object.entries(statusLabels).map(([v, s]) => (
                <option key={v} value={v}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Сортировка
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="new">Сначала новые</option>
              <option value="old">Сначала старые</option>
              <option value="updated">По обновлению</option>
            </select>
          </label>
        </div>
      )}
      {filtered.length ? <RequestRows items={filtered} /> : <div className="ph">Заявок нет</div>}
    </>
  );
}
export function Notifications({ drawer = false }: { drawer?: boolean }) {
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      call<{ id: number; requestId: string; text: string; created: string }[]>(
        endpoint + '/notifications',
      ),
    refetchInterval: 10000,
  });
  return (
    <section>
      {!drawer && <h1>Уведомления</h1>}
      {q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : q.isPending ? (
        <div className="ph">Загрузка…</div>
      ) : q.data.length ? (
        q.data.map((n) => (
          <Link className="ni un p-notice" key={n.id} to={'/requests/' + n.requestId}>
            {n.text}
            <i>{date(n.created)}</i>
          </Link>
        ))
      ) : (
        <div className="ph">Уведомлений нет.</div>
      )}
    </section>
  );
}
