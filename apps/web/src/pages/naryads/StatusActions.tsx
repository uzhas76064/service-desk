import { useState } from 'react';
import { Modal } from '../../components/Modal.js';
import { Confirm } from '../../components/Confirm.js';
import { needsExecutor, STATUS_TRANSITIONS } from '@service-desk/shared';
import type { NaryadStatus, Naryad, ChangeStatus } from '@service-desk/shared';

const STATUS_ACTION_LABELS: Record<string, string> = {
  assigned: 'Назначить',
  accepted: 'Отметить принятие',
  new: 'Снять назначение',
  in_progress: 'Отметить начало работы',
  on_hold: 'Отложить',
  done: 'Отметить выполнение',
  cancelled: 'Отменить',
};

interface Props {
  naryad: Naryad;
  onStatusChange: (payload: ChangeStatus) => void;
  isPending: boolean;
  executorName?: string;
}

export function StatusActions({ naryad: n, onStatusChange, isPending, executorName }: Props) {
  const [statusModal, setStatusModal] = useState<NaryadStatus | null>(null);
  const [comment, setComment] = useState('');
  const [resolution, setResolution] = useState('');
  const [reason, setReason] = useState('');
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const transitions = (STATUS_TRANSITIONS[n.status] || [])
    .filter((status) => status !== 'assigned' && (n.executor_id != null || !needsExecutor(status)));

  function handleSubmit() {
    if (!statusModal) return;
    const payload: ChangeStatus = { status: statusModal, version: n.version, comment: comment || null };
    if (statusModal === 'done') payload.resolution = resolution;
    if (statusModal === 'cancelled') payload.cancel_reason = reason;
    if (statusModal === 'on_hold') payload.hold_reason = reason;
    onStatusChange(payload);
    setStatusModal(null);
  }

  return (
    <>
      <div className="card">
        <div className="section-title" style={{ margin: '0 0 8px', border: 0, padding: 0 }}>Действия</div>
        {n.executor_id != null ? (
          <p>Исполнитель: {executorName ?? `№${n.executor_id}`}. Отметки из панели записываются от вашего имени.</p>
        ) : n.status !== 'cancelled' && (
          <p>Чтобы отмечать этапы работы, назначьте исполнителя в форме редактирования.</p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {transitions.map((to) => (
            <button key={to} className={`btn ${to === 'cancelled' ? 'btn-danger' : ''} ${to === 'done' ? 'btn-primary' : ''}`}
              disabled={isPending}
              onClick={() => {
                if (to === 'cancelled') { setCancelConfirm(true); return; }
                if (to === 'done' || to === 'on_hold') { setStatusModal(to); setComment(''); setResolution(''); setReason(''); return; }
                onStatusChange({ status: to, version: n.version });
              }}
            >
              {n.status === 'done' && to === 'in_progress' ? 'Вернуть в работу' : STATUS_ACTION_LABELS[to]}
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

      {statusModal && (
        <Modal title={STATUS_ACTION_LABELS[statusModal]} onClose={() => setStatusModal(null)} footer={
          <>
            <button className="btn" onClick={() => setStatusModal(null)}>Отмена</button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={isPending}>
              {isPending ? 'Сохранение...' : 'Подтвердить'}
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
            onStatusChange({ status: 'cancelled', version: n.version, cancel_reason: r });
          }}
        />
      )}
    </>
  );
}
