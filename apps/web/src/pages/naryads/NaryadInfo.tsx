import { formatDate } from '../../utils.js';
import type { NaryadEvent } from '@service-desk/shared';

interface Props {
  naryad: any;
  executor: any;
  wtMap: Map<number, any>;
  actorName: (event: NaryadEvent) => string | undefined;
}

export function NaryadInfo({ naryad: n, executor, wtMap, actorName }: Props) {
  return (
    <div>
      <div className="card">
        <div className="kv">
          <div className="kv-label">Организация</div><div className="kv-value">{n.org_name || '—'}</div>
          <div className="kv-label">Описание</div><div className="kv-value">{n.title}</div>
          <div className="kv-label">Адрес</div><div className="kv-value">{n.address || '—'}</div>
          <div className="kv-label">Контакт</div><div className="kv-value">{n.contact_name || '—'}</div>
          <div className="kv-label">Телефон</div>
          <div className="kv-value">
            {n.phone ? <a href={`tel:${n.phone}`}>{n.phone}</a> : '—'}
            {n.phone_extra && <span style={{ marginLeft: 8, fontSize: 12 }}>{n.phone_extra}</span>}
          </div>
          <div className="kv-label">Дата</div><div className="kv-value">{formatDate(n.planned_date)}</div>
          <div className="kv-label">Время</div><div className="kv-value">{n.planned_time?.slice(0, 5) || '—'}</div>
          <div className="kv-label">Выезд</div><div className="kv-value">{n.is_onsite ? 'Да' : 'Нет (удалённо)'}</div>
          <div className="kv-label">В расчёт</div><div className="kv-value">{n.in_settlement ? 'Да' : 'Нет'}</div>
          <div className="kv-label">Исполнитель</div>
          <div className="kv-value">{executor ? executor.full_name : '— не назначен —'}</div>
          {n.kkt_model && <><div className="kv-label">Модель ККТ</div><div className="kv-value">{n.kkt_model}</div></>}
          {n.kkt_serial && <><div className="kv-label">Серийный №</div><div className="kv-value">{n.kkt_serial}</div></>}
        </div>

        {n.description && (
          <>
            <div className="section-title">Заметки</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{n.description}</div>
          </>
        )}

        {n.resolution && (
          <>
            <div className="section-title">Что сделано</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{n.resolution}</div>
          </>
        )}

        {n.cancel_reason && (
          <>
            <div className="section-title">Причина отмены</div>
            <div>{n.cancel_reason}</div>
          </>
        )}
      </div>

      {n.work_items?.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="section-title" style={{ margin: '0 0 6px', border: 0, padding: 0 }}>Виды работ</div>
          <table>
            <thead><tr><th>Вид работ</th><th style={{ width: 60 }}>Кол-во</th><th style={{ width: 80 }}>Коэфф.</th></tr></thead>
            <tbody>
              {n.work_items.map((wi: any) => {
                const wt = wtMap.get(wi.work_type_id);
                return (
                  <tr key={wi.id}>
                    <td>{wt?.name || `#${wi.work_type_id}`}</td>
                    <td>{wi.qty}</td>
                    <td>{wi.coefficient}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {n.events?.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="section-title" style={{ margin: '0 0 6px', border: 0, padding: 0 }}>История</div>
          <ul className="timeline">
            {[...n.events].reverse().map((ev: any) => (
              <li key={ev.id}>
                <strong>{ev.event_type}</strong>
                {ev.from_status && <> {ev.from_status} → {ev.to_status}</>}
                <div>Автор: {ev.actor_id != null ? actorName(ev) : ev.actor_type === 'system' ? 'Система' : 'Не указан'}</div>
                {ev.comment && <div style={{ fontSize: 12 }}>{ev.comment}</div>}
                <div className="time">{new Date(ev.created_at).toLocaleString('ru')}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
