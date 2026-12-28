import type { PublicExecutor } from '@service-desk/shared';
export interface NaryadDetailsData {
  org_name?: string | null;
  title?: string | null;
  address?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  phone_extra?: string | null;
  planned_date?: string | null;
  planned_time?: string | null;
  is_onsite?: boolean | null;
  in_settlement?: boolean | null;
  kkt_model?: string | null;
  kkt_serial?: string | null;
}

interface Props {
  naryad: NaryadDetailsData;
  executor: Pick<PublicExecutor, 'full_name'> | null | undefined;
  formatDate?: (date?: string | null) => string;
}

function defaultFormatDate(date?: string | null): string {
  if (!date) return '—';
  const [y, m, d] = date.split('-');
  return d && m && y ? `${d}.${m}.${y}` : date;
}

export function NaryadDetails({
                                naryad: n,
                                executor,
                                formatDate = defaultFormatDate,
                              }: Props) {
  return (
    <dl className="kv" style={{ margin: 0 }}>
      <dt className="kv-label">Организация</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.org_name || '—'}</dd>

      <dt className="kv-label">Описание</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.title || '—'}</dd>

      <dt className="kv-label">Адрес</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.address || '—'}</dd>

      <dt className="kv-label">Контакт</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.contact_name || '—'}</dd>

      <dt className="kv-label">Телефон</dt>
      <dd className="kv-value" style={{ margin: 0 }}>
        {n.phone ? <a href={`tel:${n.phone}`}>{n.phone}</a> : '—'}
        {n.phone_extra && <span style={{ marginLeft: 8, fontSize: 12 }}>{n.phone_extra}</span>}
      </dd>

      <dt className="kv-label">Дата</dt>
      <dd className="kv-value" style={{ margin: 0 }}>
        {n.planned_date ? (
          <time dateTime={n.planned_date}>{formatDate(n.planned_date)}</time>
        ) : (
          '—'
        )}
      </dd>

      <dt className="kv-label">Время</dt>
      <dd className="kv-value" style={{ margin: 0 }}>
        {n.planned_time ? (
          <time dateTime={n.planned_time.slice(0, 5)}>{n.planned_time.slice(0, 5)}</time>
        ) : (
          '—'
        )}
      </dd>

      <dt className="kv-label">Выезд</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.is_onsite ? 'Да' : 'Нет (удалённо)'}</dd>

      <dt className="kv-label">В расчёт</dt>
      <dd className="kv-value" style={{ margin: 0 }}>{n.in_settlement ? 'Да' : 'Нет'}</dd>

      <dt className="kv-label">Исполнитель</dt>
      <dd className="kv-value" style={{ margin: 0 }}>
        {executor?.full_name || '— не назначен —'}
      </dd>

      {n.kkt_model && (
        <>
          <dt className="kv-label">Модель ККТ</dt>
          <dd className="kv-value" style={{ margin: 0 }}>{n.kkt_model}</dd>
        </>
      )}

      {n.kkt_serial && (
        <>
          <dt className="kv-label">Серийный №</dt>
          <dd className="kv-value" style={{ margin: 0 }}>{n.kkt_serial}</dd>
        </>
      )}
    </dl>
  );
}
