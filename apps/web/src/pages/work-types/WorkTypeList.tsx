import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.js';
import { Modal } from '../../components/Modal.js';
import { useAuth } from '../../auth.js';

export function WorkTypeList() {
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = useAuth().user?.role === 'admin';
  const [editModal, setEditModal] = useState<any | null>(null);

  const { data: workTypes, isLoading } = useQuery({ queryKey: ['work-types'], queryFn: api.workTypes.list });

  const createMut = useMutation({
    mutationFn: (data: any) => api.workTypes.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['work-types'] }); setEditModal(null); toast({ title: 'Вид работ создан', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => api.workTypes.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['work-types'] }); setEditModal(null); toast({ title: 'Сохранено', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  function handleSave() {
    if (!editModal) return;
    const data = {
      name: editModal.name,
      coefficient: editModal.coefficient === '' ? 1 : Number(editModal.coefficient),
      sort: Number(editModal.sort) || 0,
      active: editModal.active !== false,
    };
    if (editModal.id) updateMut.mutate({ id: editModal.id, data });
    else createMut.mutate(data);
  }

  return (
    <div>
      <div className="toolbar">
        <h2 style={{ margin: 0, color: 'var(--st)' }}>Виды работ</h2>
        <div style={{ flex: 1 }} />
        {canManage && <button className="btn btn-primary" onClick={() => setEditModal({ name: '', coefficient: 1, sort: 0, active: true })}>
          + Добавить
        </button>}
      </div>

      {isLoading && <div className="loading">Загрузка...</div>}

      {!isLoading && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 50 }}>ID</th>
                <th>Название</th>
                <th style={{ width: 100 }}>Коэффициент</th>
                <th style={{ width: 80 }}>Порядок</th>
                <th style={{ width: 80 }}>Активен</th>
                <th style={{ width: 100 }}></th>
              </tr>
            </thead>
            <tbody>
              {(workTypes || []).map((wt: any) => (
                <tr key={wt.id} style={{ opacity: wt.active ? 1 : 0.5 }}>
                  <td>{wt.id}</td>
                  <td><strong>{wt.name}</strong></td>
                  <td>{wt.coefficient}</td>
                  <td>{wt.sort}</td>
                  <td>{wt.active ? 'Да' : 'Нет'}</td>
                  <td>
                    {canManage && <button className="btn btn-sm" onClick={() => setEditModal({ ...wt })}>Ред.</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editModal && (
        <Modal title={editModal.id ? 'Редактировать вид работ' : 'Новый вид работ'} onClose={() => setEditModal(null)} footer={
          <>
            <button className="btn" onClick={() => setEditModal(null)}>Отмена</button>
            <button className="btn btn-primary" onClick={handleSave}
              disabled={createMut.isPending || updateMut.isPending || !editModal.name}>
              {createMut.isPending || updateMut.isPending ? 'Сохранение...' : 'Сохранить'}
            </button>
          </>
        }>
          <div className="form-group">
            <label className="form-label">Название *</label>
            <input className="form-input" value={editModal.name}
              onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="form-group">
              <label className="form-label">Коэффициент</label>
              <input className="form-input" type="number" step="0.1" min="0" value={editModal.coefficient}
                onChange={(e) => setEditModal({ ...editModal, coefficient: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Порядок</label>
              <input className="form-input" type="number" value={editModal.sort}
                onChange={(e) => setEditModal({ ...editModal, sort: e.target.value })} />
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={editModal.active !== false}
              onChange={(e) => setEditModal({ ...editModal, active: e.target.checked })} />
            Активен
          </label>
        </Modal>
      )}
    </div>
  );
}
