import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Kkt } from '@service-desk/shared';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';

function KktForm({ kkt, onClose, onSaved }: { kkt: Kkt | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(kkt?.name ?? '');
  const save = useMutation({
    mutationFn: () => kkt ? api.kkts.update(kkt.id, name.trim()) : api.kkts.create(name.trim()),
    onSuccess: onSaved,
  });
  return <form className="card directory-editor" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
    <h3>{kkt ? 'Редактирование ККТ' : 'Новая ККТ'}</h3>
    <label className="form-group">Название ККТ *
      <input className="form-input" required maxLength={100} value={name} disabled={save.isPending}
        onChange={(event) => setName(event.target.value)} />
    </label>
    <div className="directory-actions">
      <button className="btn btn-primary" disabled={!name.trim() || save.isPending}>{save.isPending ? 'Сохранение…' : 'Сохранить ККТ'}</button>
      <button type="button" className="btn" disabled={save.isPending} onClick={onClose}>Отмена</button>
    </div>
    {save.error && <p className="error-msg" role="alert">{save.error.message}</p>}
  </form>;
}

export function KktList() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const directory = useQuery({ queryKey: ['kkts'], queryFn: api.kkts.list });
  const [editing, setEditing] = useState<Kkt | null>();
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase('ru');
  const rows = (directory.data ?? []).filter((entry) => entry.name.toLocaleLowerCase('ru').includes(query));
  const canManage = user?.role === 'admin';
  return <div>
    <div className="directory-toolbar"><h2>ККТ</h2>
      {canManage && <button className="btn btn-primary" onClick={() => setEditing(null)}>Добавить ККТ</button>}
    </div>
    {canManage && editing !== undefined && <KktForm key={editing?.id ?? 'new'} kkt={editing}
      onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); void qc.invalidateQueries({ queryKey: ['kkts'] }); }} />}
    <label className="form-group directory-search">Поиск ККТ
      <input type="search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>
    {directory.isLoading && <p>Загрузка ККТ…</p>}
    {directory.error && <p className="error-msg" role="alert">{directory.error.message}</p>}
    {directory.data && rows.length === 0 && <p>{query ? 'ККТ не найдены.' : 'В справочнике пока нет ККТ.'}</p>}
    {rows.length > 0 && <div className="table-wrap"><table className="data-table directory-table">
      <thead><tr><th>Название ККТ</th>{canManage && <th>Действия</th>}</tr></thead>
      <tbody>{rows.map((entry) => <tr key={entry.id}><td>{entry.name}</td>
        {canManage && <td><button className="btn btn-sm" onClick={() => setEditing(entry)}>Редактировать</button></td>}
      </tr>)}</tbody>
    </table></div>}
  </div>;
}
