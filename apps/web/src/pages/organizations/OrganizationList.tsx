import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';

export function OrganizationList() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const directory = useQuery({ queryKey: ['organizations'], queryFn: api.organizations.list });
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [selectedId, setSelectedId] = useState<number>();
  const selected = directory.data?.find((organization) => organization.id === selectedId) ?? directory.data?.[0];
  const canManage = user?.role === 'admin';

  const create = useMutation({
    mutationFn: api.organizations.create,
    onSuccess: (organization) => {
      queryClient.setQueryData<typeof directory.data>(['organizations'], (rows) => [...(rows ?? []), organization]);
      setName('');
      setAddress('');
      setSelectedId(organization.id);
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
  const addAddress = useMutation({
    mutationFn: ({ id, value }: { id: number; value: string }) => api.organizations.addAddress(id, value),
    onSuccess: (_, { id }) => {
      setSelectedId(id);
      setAddress('');
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
  });

  return (
    <div>
      <h2>Организации</h2>
      {canManage && (
        <form className="card" onSubmit={(event) => { event.preventDefault(); create.mutate(name.trim()); }}>
          <label className="form-label" htmlFor="new-organization">Название новой организации</label>
          <input id="new-organization" className="form-input" required maxLength={255} value={name}
            onChange={(event) => setName(event.target.value)} />
          <button className="btn btn-primary" disabled={!name.trim() || create.isPending}>Добавить организацию</button>
          {create.error && <p className="error-msg" role="alert">{create.error.message}</p>}
        </form>
      )}
      {directory.isLoading && <p>Загрузка организаций…</p>}
      {directory.error && <p className="error-msg" role="alert">{directory.error.message}</p>}
      {directory.data?.length === 0 && <p>В справочнике пока нет организаций.</p>}
      {selected && (
        <section className="card">
          <label className="form-label" htmlFor="directory-organization">Организация</label>
          <select id="directory-organization" className="form-input" value={selected.id} disabled={addAddress.isPending}
            onChange={(event) => { setSelectedId(Number(event.target.value)); setAddress(''); addAddress.reset(); }}>
            {directory.data?.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </select>
          {selected.addresses.length
            ? <ul>{selected.addresses.map((entry) => <li key={entry.id}>{entry.address}</li>)}</ul>
            : <p>Адреса ещё не добавлены.</p>}
          {canManage && (
            <form onSubmit={(event) => { event.preventDefault(); addAddress.mutate({ id: selected.id, value: address.trim() }); }}>
              <label className="form-label" htmlFor="new-organization-address">Новый адрес</label>
              <input id="new-organization-address" className="form-input" required maxLength={500} value={address}
                onChange={(event) => setAddress(event.target.value)} />
              <button className="btn btn-primary" disabled={!address.trim() || addAddress.isPending}>Добавить адрес</button>
              {addAddress.error && <p className="error-msg" role="alert">{addAddress.error.message}</p>}
            </form>
          )}
        </section>
      )}
    </div>
  );
}
