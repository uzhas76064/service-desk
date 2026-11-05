import { Modal } from '../../components/Modal.js';

interface Props {
  editModal: any;
  setEditModal: (v: any) => void;
  onSave: () => void;
  isPending: boolean;
}

export function ExecutorForm({ editModal, setEditModal, onSave, isPending }: Props) {
  return (
    <Modal title={editModal.id ? 'Редактировать исполнителя' : 'Новый исполнитель'} onClose={() => setEditModal(null)} footer={
      <>
        <button className="btn" onClick={() => setEditModal(null)}>Отмена</button>
        <button className="btn btn-primary" onClick={onSave}
          disabled={isPending || !editModal.full_name}>
          {isPending ? 'Сохранение...' : 'Сохранить'}
        </button>
      </>
    }>
      <div className="form-group">
        <label className="form-label">ФИО *</label>
        <input className="form-input" value={editModal.full_name}
          onChange={(e) => setEditModal({ ...editModal, full_name: e.target.value })} />
      </div>
      <div className="form-group">
        <label className="form-label">Телефон</label>
        <input className="form-input" value={editModal.phone || ''}
          onChange={(e) => setEditModal({ ...editModal, phone: e.target.value })} />
      </div>
      <div className="form-group">
        <label className="form-label">Зона</label>
        <input className="form-input" value={editModal.zone || ''}
          onChange={(e) => setEditModal({ ...editModal, zone: e.target.value })} />
      </div>
    </Modal>
  );
}
