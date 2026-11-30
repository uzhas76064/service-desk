import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  emptyDraft,
  statusLabels,
  type PortalSummary,
  type PortalStatus,
} from '@service-desk/shared';
import { date, call, endpoint, loadList, requests } from './api.js';
export const closed = (s: PortalStatus) => s === 'done' || s === 'cancelled';
export function Badge({ status }: { status: PortalStatus }) {
  return <span className={'p-status ' + status}>{statusLabels[status]}</span>;
}
export function RequestRows({ items }: { items: PortalSummary[] }) {
  return (
    <div className="request-rows">
      {items.map((r) => (
        <Link className="request-row" to={'/requests/' + r.id} key={r.id}>
          <div>
            <small>
              {r.number ?? (r.status === 'draft' ? 'Черновик' : 'Ожидает номера')} ·{' '}
              {date(r.created)}
            </small>
            <strong>{r.type || 'Тип работ не выбран'}</strong>
            <span>{r.problem || 'Описание не заполнено'}</span>
            <small>
              Обновлена {date(r.updated)}
              {r.priority === 'urgent' ? ' · Аварийная' : ''}
              {r.deadline && !closed(r.status) && new Date(r.deadline) < new Date()
                ? ' · Срок прошёл'
                : ''}
              {r.unread ? ' · Есть обновления' : ''}
            </small>
          </div>
          <Badge status={r.status} />
        </Link>
      ))}
    </div>
  );
}
export function Overview({ home = false }: { home?: boolean }) {
  const list = useQuery({ queryKey: ['requests'], queryFn: loadList, refetchInterval: 10000 });
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [order, setOrder] = useState('updated');
  const nav = useNavigate(),
    callbackKey = useRef<string | null>(null);
  const callback = useMutation({
    mutationFn: () =>
      call<{ id: string }>(requests, 'POST', {
        id: (callbackKey.current ??= crypto.randomUUID()),
        draft: emptyDraft,
        callback: true,
      }),
    onSuccess: (r) => {
      callbackKey.current = null;
      nav('/requests/' + r.id);
    },
  });
  if (list.isPending) return <p>Загружаем заявки…</p>;
  if (list.error) return <p role="alert">{list.error.message}</p>;
  const items = list.data,
    active = items.filter((r) => !closed(r.status) && r.status !== 'draft');
  const section = (title: string, rows: PortalSummary[], empty: string) => (
    <section className="paper">
      <h2>{title}</h2>
      {rows.length ? <RequestRows items={rows.slice(0, 4)} /> : <p>{empty}</p>}
    </section>
  );
  const filtered = items
    .filter(
      (r) =>
        (filter === 'all' ||
          filter === r.status ||
          (filter === 'active' && active.includes(r)) ||
          (filter === 'closed' && closed(r.status))) &&
        [r.number, r.type, r.problem]
          .join(' ')
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      order === 'old'
        ? a.created.localeCompare(b.created)
        : order === 'new'
          ? b.created.localeCompare(a.created)
          : b.updated.localeCompare(a.updated),
    );
  return (
    <>
      <header className="p-heading">
        <h1>{home ? 'Личный кабинет' : 'Мои заявки'}</h1>
        <Link className="primary" to="/new">
          Создать заявку
        </Link>
      </header>
      {home ? (
        <>
          {items.some((r) => r.status === 'question') &&
            section(
              'Требуется ваш ответ',
              items.filter((r) => r.status === 'question'),
              '',
            )}
          {section('Активные заявки', active, 'Сейчас нет заявок в работе.')}
          {section(
            'Черновики',
            items.filter((r) => r.status === 'draft'),
            'Сохранённые черновики появятся здесь.',
          )}
          {section(
            'Последние заявки',
            items.filter((r) => r.status !== 'draft'),
            'Вы ещё не отправляли заявок.',
          )}
          <Notifications compact />
          <section className="p-support">
            <h2>Связаться с сервисной службой</h2>
            <button disabled={callback.isPending} onClick={() => callback.mutate()}>
              Заказать обратный звонок
            </button>
            {callback.error && <p role="alert">{callback.error.message}</p>}
          </section>
        </>
      ) : (
        <>
          <div className="p-filters">
            <label>
              Поиск
              <input
                placeholder="Номер, тип или описание"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label>
              Статус
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">Все заявки</option>
                <option value="active">Активные</option>
                <option value="closed">Завершённые</option>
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
                <option value="updated">По обновлению</option>
                <option value="new">Сначала новые</option>
                <option value="old">Сначала старые</option>
              </select>
            </label>
          </div>
          <section className="paper">
            {filtered.length ? (
              <RequestRows items={filtered} />
            ) : (
              <p>Заявок по этим условиям нет.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
export function Notifications({ compact = false }: { compact?: boolean }) {
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      call<{ id: number; requestId: string; text: string; created: string }[]>(
        endpoint + '/notifications',
      ),
    refetchInterval: 10000,
  });
  return (
    <section className="paper">
      {compact ? <h2>Новые уведомления</h2> : <h1>Уведомления</h1>}
      {q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : q.isPending ? (
        <p>Загрузка…</p>
      ) : q.data.length ? (
        (compact ? q.data.slice(0, 3) : q.data).map((n) => (
          <Link key={n.id} className="p-notice" to={'/requests/' + n.requestId}>
            {n.text}
            <small>{date(n.created)}</small>
          </Link>
        ))
      ) : (
        <p>Новых уведомлений нет.</p>
      )}
    </section>
  );
}
