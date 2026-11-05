import { useParams, useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.js';
import { StatusBadge, PriorityBadge } from '../components/StatusBadge.js';
import { Modal } from '../components/Modal.js';
import { Confirm } from '../components/Confirm.js';
import { STATUS_TRANSITIONS } from '@service-desk/shared';
import { formatDate } from '../utils.js';
import type { NaryadStatus } from '@service-desk/shared';

const STATUS_ACTION_LABELS: Record<string, string> = {
  assigned: 'Назначить',
  accepted: 'Принять',
  new: 'Снять назначение',
  in_progress: 'Начать работу',
  on_hold: 'Отложить',
  done: 'Завершить',
  cancelled: 'Отменить',
};

export function NaryadDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [statusModal, setStatusModal] = useState<NaryadStatus | null>(null);
  const [comment, setComment] = useState('');
  const [resolution, setResolution] = useState('');
  const [reason, setReason] = useState('');
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const { data: naryad, isLoading, error } = useQuery({
    queryKey: ['naryad', id],
    queryFn: () => api.naryads.get(Number(id)),
  });

  const { data: executors } = useQuery({ queryKey: ['executors'], queryFn: api.executors.list });
  const { data: workTypes } = useQuery({ queryKey: ['work-types'], queryFn: api.workTypes.list });

  const statusMut = useMutation({
    mutationFn: (data: any) => api.naryads.changeStatus(Number(id), data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['naryad', id] });
      qc.invalidateQueries({ queryKey: ['naryads'] });
      setStatusModal(null);
      toast({ title: 'Статус изменён', type: 'success' });
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  if (isLoading) return <div className="loading">Загрузка...</div>;
  if (error) return <div className="error-msg">{(error as Error).message}</div>;
  if (!naryad) return <div className="empty">Наряд не найден</div>;

  const n = naryad;
  const transitions = STATUS_TRANSITIONS[n.status as NaryadStatus] || [];
  const executorMap = new Map((executors || []).map((e: any) => [e.id, e]));
  const wtMap = new Map((workTypes || []).map((w: any) => [w.id, w]));
  const executor = n.executor_id ? executorMap.get(n.executor_id) : null;

  function handleStatusSubmit() {
    if (!statusModal) return;
    const payload: any = { status: statusModal, version: n.version, comment: comment || null };
    if (statusModal === 'done') payload.resolution = resolution;
    if (statusModal === 'cancelled') payload.cancel_reason = reason;
    if (statusModal === 'on_hold') payload.hold_reason = reason;
    statusMut.mutate(payload);
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button className="btn btn-sm" onClick={() => nav('/naryads')}>← Назад</button>
        <h2 style={{ margin: 0, color: 'var(--st)' }}>Наряд №{n.id}</h2>
        <StatusBadge status={n.status} />
        <PriorityBadge priority={n.priority} />
        <div style={{ flex: 1 }} />
        <button className="btn" onClick={() => nav(`/naryads/${n.id}/edit`)}>Редактировать</button>
        <button className="btn" onClick={() => nav(`/naryads/new?copy=${n.id}`)}>Создать такой же</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 12, alignItems: 'start' }}>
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
                    {ev.comment && <div style={{ fontSize: 12 }}>{ev.comment}</div>}
                    <div className="time">{new Date(ev.created_at).toLocaleString('ru')}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div>
          <div className="card">
            <div className="section-title" style={{ margin: '0 0 8px', border: 0, padding: 0 }}>Действия</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {transitions.map((to) => (
                <button key={to} className={`btn ${to === 'cancelled' ? 'btn-danger' : ''} ${to === 'done' ? 'btn-primary' : ''}`}
                  onClick={() => {
                    if (to === 'cancelled') { setCancelConfirm(true); return; }
                    if (to === 'done' || to === 'on_hold') { setStatusModal(to); setComment(''); setResolution(''); setReason(''); return; }
                    statusMut.mutate({ status: to, version: n.version });
                  }}
                >
                  {STATUS_ACTION_LABELS[to] || to}
                </button>
              ))}
            </div>
          </div>

          <div className="card" style={{ marginTop: 8, fontSize: 12, color: '#8a7a6a' }}>
            <div>Версия: {n.version}</div>
            <div>Источник: {n.source}</div>
            <div>Создан: {new Date(n.created_at).toLocaleString('ru')}</div>
            <div>Обновлён: {new Date(n.updated_at).toLocaleString('ru')}</div>
            {n.done_at && <div>Выполнен: {new Date(n.done_at).toLocaleString('ru')}</div>}
          </div>
        </div>
      </div>

      {statusModal && (
        <Modal title={STATUS_ACTION_LABELS[statusModal]} onClose={() => setStatusModal(null)} footer={
          <>
            <button className="btn" onClick={() => setStatusModal(null)}>Отмена</button>
            <button className="btn btn-primary" onClick={handleStatusSubmit} disabled={statusMut.isPending}>
              {statusMut.isPending ? 'Сохранение...' : 'Подтвердить'}
            </button>
          </>
        }>
          {statusModal === 'done' && (
            <div className="form-group">
              <label className="form-label">Что сделано *</label>
              <textarea className="form-input" value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </div>
          )}
          {statusModal === 'on_hold' && (
            <div className="form-group">
              <label className="form-label">Причина *</label>
              <select className="form-input" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">— выберите —</option>
                <option>Не дозвонились</option>
                <option>Клиента нет</option>
                <option>Ждём запчасть</option>
                <option value="__custom">Другое...</option>
              </select>
              {reason === '__custom' && (
                <input className="form-input" style={{ marginTop: 4 }} placeholder="Укажите причину"
                  onChange={(e) => setReason(e.target.value)} />
              )}
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Комментарий</label>
            <textarea className="form-input" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        </Modal>
      )}

      {cancelConfirm && (
        <Confirm
          title="Отмена наряда"
          message="Вы уверены, что хотите отменить наряд? Это действие нельзя отменить."
          confirmLabel="Отменить наряд"
          danger
          onCancel={() => setCancelConfirm(false)}
          onConfirm={() => {
            const r = prompt('Причина отмены:');
            if (!r) return;
            setCancelConfirm(false);
            statusMut.mutate({ status: 'cancelled', version: n.version, cancel_reason: r });
          }}
        />
      )}
    </div>
  );
}
