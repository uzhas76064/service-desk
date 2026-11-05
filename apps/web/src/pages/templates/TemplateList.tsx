import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.js';
import { Modal } from '../../components/Modal.js';
import { Confirm } from '../../components/Confirm.js';

export function TemplateList() {
  const toast = useToast();
  const qc = useQueryClient();
  const [editModal, setEditModal] = useState<any | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  const { data: templates, isLoading } = useQuery({ queryKey: ['templates'], queryFn: api.templates.list });

  const createMut = useMutation({
    mutationFn: (data: any) => api.templates.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['templates'] }); setEditModal(null); toast({ title: 'Шаблон создан', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => api.templates.update(id, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['templates'] }); setEditModal(null); toast({ title: 'Сохранено', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => api.templates.remove(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['templates'] }); setDeleteConfirm(null); toast({ title: 'Шаблон удалён', type: 'success' }); },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  function handleSave() {
    if (!editModal) return;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(editModal.payloadStr || '{}');
    } catch {
      toast({ title: 'Ошибка', message: 'Невалидный JSON', type: 'error' });
      return;
    }
    const data = { name: editModal.name, payload };
    if (editModal.id) updateMut.mutate({ id: editModal.id, data });
    else createMut.mutate(data);
  }

  function openEdit(tpl?: any) {
    if (tpl) {
      setEditModal({ ...tpl, payloadStr: JSON.stringify(tpl.payload, null, 2) });
    } else {
      setEditModal({ name: '', payloadStr: '{\n  "title": "",\n  "org_name": "",\n  "is_onsite": false,\n  "work_items": []\n}' });
    }
  }

  return (
    <div>
      <div className="toolbar">
        <h2 style={{ margin: 0, color: 'var(--st)' }}>Шаблоны нарядов</h2>
        <div style={{ flex: 1 }} />
        <button className="btn btn-primary" onClick={() => openEdit()}>+ Добавить</button>
      </div>

      {isLoading && <div className="loading">Загрузка...</div>}

      {!isLoading && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 50 }}>ID</th>
                <th>Название</th>
                <th>Содержимое</th>
                <th style={{ width: 140 }}></th>
              </tr>
            </thead>
            <tbody>
              {(templates || []).map((t: any) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td><strong>{t.name}</strong></td>
                  <td style={{ fontSize: 11, fontFamily: 'monospace', maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {JSON.stringify(t.payload)}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn btn-sm" onClick={() => openEdit(t)}>Ред.</button>
                      <button className="btn btn-sm btn-danger" onClick={() => setDeleteConfirm(t.id)}>Удалить</button>
                    </div>
                  </td>
                </tr>
              ))}
              {(templates || []).length === 0 && (
                <tr><td colSpan={4} style={{ textAlign: 'center', color: '#8a7a6a' }}>Шаблонов нет</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editModal && (
        <Modal title={editModal.id ? 'Редактировать шаблон' : 'Новый шаблон'} onClose={() => setEditModal(null)} footer={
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
          <div className="form-group">
            <label className="form-label">Данные шаблона (JSON)</label>
            <textarea className="form-input" rows={10} style={{ fontFamily: 'monospace', fontSize: 12 }}
              value={editModal.payloadStr}
              onChange={(e) => setEditModal({ ...editModal, payloadStr: e.target.value })} />
          </div>
        </Modal>
      )}

      {deleteConfirm !== null && (
        <Confirm
          title="Удалить шаблон"
          message="Шаблон будет удалён без возможности восстановления."
          confirmLabel="Удалить"
          danger
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={() => deleteMut.mutate(deleteConfirm)}
        />
      )}
    </div>
  );
}
