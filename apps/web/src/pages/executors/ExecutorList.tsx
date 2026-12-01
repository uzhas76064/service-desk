import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.js';
import { Modal } from '../../components/Modal.js';
import { Confirm } from '../../components/Confirm.js';
import { ExecutorForm } from './ExecutorForm.js';
import { ExecutorAccountForm } from './ExecutorAccountForm.js';
import { useAuth } from '../../auth.js';

const STATUS_LABELS: Record<string, string> = {
  invited: 'Приглашён',
  pending: 'Ожидает',
  active: 'Активен',
  disabled: 'Отключён',
};

export function ExecutorList() {
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canManage = user?.role === 'admin';
  const queryKey = ['executors', canManage ? 'management' : 'read-only'];
  const [accountExecutor, setAccountExecutor] = useState<{ id: number; full_name: string } | null>(null);
  const [editModal, setEditModal] = useState<any | null>(null);
  const [disableConfirm, setDisableConfirm] = useState<number | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  const { data: executors, isLoading } = useQuery({ queryKey, queryFn: api.executors.list });

  const createMut = useMutation({
    mutationFn: (data: any) => api.executors.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['executors'] }); setEditModal(null); toast({ title: 'Исполнитель создан', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => api.executors.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['executors'] }); setEditModal(null); toast({ title: 'Сохранено', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const inviteMut = useMutation({
    mutationFn: (id: number) => api.executors.invite(id),
    onSuccess: (res) => {
      setInviteUrl(res.invite_url || `/start ${res.token}`);
      void qc.invalidateQueries({ queryKey: ['executors'] });
      toast({ title: 'Приглашение создано', type: 'success' });
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => api.executors.setStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['executors'] });
      setDisableConfirm(null);
      toast({ title: 'Статус изменён', type: 'success' });
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  function handleSave() {
    if (!editModal) return;
    const data = { full_name: editModal.full_name, phone: editModal.phone || null, zone: editModal.zone || null };
    if (editModal.id) updateMut.mutate({ id: editModal.id, data });
    else createMut.mutate(data);
  }

  return (
    <div>
      <div className="toolbar">
        <h2 style={{ margin: 0, color: 'var(--st)' }}>Исполнители</h2>
        <div style={{ flex: 1 }} />
        {canManage && <button className="btn btn-primary" onClick={() => setEditModal({ full_name: '', phone: '', zone: '' })}>
          + Добавить
        </button>}
      </div>

      {isLoading && <div className="loading">Загрузка...</div>}

      {!isLoading && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>ФИО</th>
                <th>Телефон</th>
                <th>Зона</th>
                <th>Статус</th>
                <th>Telegram</th>
                {canManage && <th>Действия</th>}
              </tr>
            </thead>
            <tbody>
              {(executors || []).map((ex: any) => (
                <tr key={ex.id}>
                  <td>{ex.id}</td>
                  <td><strong>{ex.full_name}</strong></td>
                  <td>{ex.phone || '—'}</td>
                  <td>{ex.zone || '—'}</td>
                  <td>
                    <span className={`badge ${ex.status === 'active' ? 'badge-done' : ex.status === 'disabled' ? 'badge-cancelled' : 'badge-new'}`}>
                      {STATUS_LABELS[ex.status] || ex.status}
                    </span>
                  </td>
                  <td>{ex.telegram_id ? (ex.telegram_name ? `@${ex.telegram_name}` : ex.telegram_id) : '—'}</td>
                  {canManage && <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn btn-sm" onClick={() => setEditModal({ ...ex })}>Ред.</button>
                      {ex.has_web_account ? <span>Вход выдан</span> : (
                        <button className="btn btn-sm" onClick={() => setAccountExecutor(ex)}>Создать вход</button>
                      )}
                      {!ex.telegram_id && <button className="btn btn-sm" onClick={() => inviteMut.mutate(ex.id)}
                        disabled={inviteMut.isPending}>Пригласить</button>}
                      {ex.status === 'active' && (
                        <button className="btn btn-sm btn-danger" onClick={() => setDisableConfirm(ex.id)}>Откл.</button>
                      )}
                      {(ex.status === 'disabled' || ex.status === 'pending') && (
                        <button className="btn btn-sm" onClick={() => statusMut.mutate({ id: ex.id, status: 'active' })}>
                          {ex.status === 'pending' ? 'Подтвердить' : 'Вкл.'}
                        </button>
                      )}
                    </div>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editModal && (
        <ExecutorForm
          editModal={editModal}
          setEditModal={setEditModal}
          onSave={handleSave}
          isPending={createMut.isPending || updateMut.isPending}
        />
      )}

      {accountExecutor && <ExecutorAccountForm executor={accountExecutor} onClose={() => setAccountExecutor(null)}
        onCreated={(login) => {
          qc.setQueryData<{ id: number; has_web_account?: boolean }[]>(queryKey, (rows) =>
            rows?.map((row) => row.id === accountExecutor.id ? { ...row, has_web_account: true } : row),
          );
          void qc.invalidateQueries({ queryKey: ['executors'] });
          setAccountExecutor(null);
          toast({ title: `Создан аккаунт «${login}»`, type: 'success' });
        }} />}

      {disableConfirm !== null && (
        <Confirm
          title="Отключить исполнителя"
          message="Исполнитель не сможет получать наряды. Продолжить?"
          confirmLabel="Отключить"
          danger
          onCancel={() => setDisableConfirm(null)}
          onConfirm={() => statusMut.mutate({ id: disableConfirm, status: 'disabled' })}
        />
      )}

      {inviteUrl && (
        <Modal title="Приглашение в Telegram" onClose={() => setInviteUrl(null)} footer={
          <button className="btn btn-primary" onClick={() => { navigator.clipboard.writeText(inviteUrl); toast({ title: 'Скопировано', type: 'success' }); }}>
            Копировать
          </button>
        }>
          {inviteUrl.startsWith('/start ') && <p>Попросите исполнителя отправить эту команду боту в личном чате.</p>}
          <div style={{ wordBreak: 'break-all', fontFamily: 'monospace', fontSize: 13, padding: 8, background: '#f5e6d3', borderRadius: 4 }}>
            {inviteUrl}
          </div>
        </Modal>
      )}
    </div>
  );
}
