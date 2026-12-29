import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Organization, OrganizationInput } from '@service-desk/shared';
import { api } from '../../api.js';
import { useAuth } from '../../auth.js';

function OrganizationForm({ organization, onClose, onSaved }: {
  organization: Organization | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(organization?.name ?? '');
  const [inn, setInn] = useState(organization?.inn ?? '');
  const [contact, setContact] = useState(organization?.contact_name ?? '');
  const [phone, setPhone] = useState(organization?.phone ?? '');
  const [extra, setExtra] = useState(organization?.phone_extra ?? '');
  const [addresses, setAddresses] = useState(organization?.addresses.length ? organization.addresses.map((entry) => entry.address) : ['']);
  const save = useMutation({
    mutationFn: (data: OrganizationInput) => organization
      ? api.organizations.update(organization.id, data) : api.organizations.create(data),
    onSuccess: onSaved,
  });

  return (
    <form className="card directory-editor" onSubmit={(event) => {
      event.preventDefault();
      save.mutate({ name, inn, contact_name: contact, phone, phone_extra: extra,
        addresses: addresses.map((address) => address.trim()).filter(Boolean) });
    }}>
      <h3>{organization ? 'Карточка организации' : 'Новая организация'}</h3>
      <fieldset disabled={save.isPending}>
        <div className="directory-form-grid">
          <label className="form-group">Наименование организации *
            <input className="form-input" required maxLength={255} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="form-group">ИНН
            <input className="form-input" inputMode="numeric" pattern="[0-9]{10}([0-9]{2})?" title="10 или 12 цифр" maxLength={12}
              value={inn} onChange={(event) => setInn(event.target.value)} />
          </label>
          <label className="form-group">Контактное лицо
            <input className="form-input" maxLength={128} value={contact} onChange={(event) => setContact(event.target.value)} />
          </label>
          <label className="form-group">Телефон
            <input className="form-input" type="tel" maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
          <label className="form-group">Доп. телефон
            <input className="form-input" type="tel" maxLength={20} value={extra} onChange={(event) => setExtra(event.target.value)} />
          </label>
        </div>
        <div className="form-group">
          <div className="form-label">Адреса установки ККТ</div>
          {addresses.map((address, index) => (
            <div className="directory-address" key={index}>
              <input className="form-input" aria-label={`Адрес установки ККТ ${index + 1}`} maxLength={500} value={address}
                onChange={(event) => setAddresses((rows) => rows.map((value, row) => row === index ? event.target.value : value))} />
              <button type="button" className="btn btn-sm" aria-label={`Убрать адрес ${index + 1}`}
                onClick={() => setAddresses((rows) => rows.filter((_, row) => row !== index))}>Убрать</button>
            </div>
          ))}
          <button type="button" className="btn btn-sm" disabled={addresses.length >= 100}
            onClick={() => setAddresses((rows) => [...rows, ''])}>Добавить адрес</button>
        </div>
        <div className="directory-actions">
          <button className="btn btn-primary" disabled={!name.trim()}>{save.isPending ? 'Сохранение…' : 'Сохранить организацию'}</button>
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
        </div>
      </fieldset>
      {save.error && <p className="error-msg" role="alert">{save.error.message}</p>}
    </form>
  );
}

export function OrganizationList() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const directory = useQuery({ queryKey: ['organizations'], queryFn: api.organizations.list });
  const [editing, setEditing] = useState<Organization | null>();
  const [search, setSearch] = useState('');
  const canManage = user?.role === 'admin';
  const query = search.trim().toLocaleLowerCase('ru');
  const rows = (directory.data ?? []).filter((organization) =>
    [organization.name, organization.inn, organization.contact_name, organization.phone, organization.phone_extra,
      ...organization.addresses.map((entry) => entry.address)].join(' ').toLocaleLowerCase('ru').includes(query));

  return (
    <div>
      <div className="directory-toolbar">
        <h2>Организации</h2>
        {canManage && <button className="btn btn-primary" onClick={() => setEditing(null)}>Добавить организацию</button>}
      </div>
      {canManage && editing !== undefined && <OrganizationForm key={editing?.id ?? 'new'} organization={editing}
        onClose={() => setEditing(undefined)} onSaved={() => {
          setEditing(undefined);
          void queryClient.invalidateQueries({ queryKey: ['organizations'] });
        }} />}
      <label className="form-group directory-search">Поиск организаций
        <input className="form-input" type="search" value={search} placeholder="Название, ИНН, адрес или контакт"
          onChange={(event) => setSearch(event.target.value)} />
      </label>
      {directory.isLoading && <p>Загрузка организаций…</p>}
      {directory.error && <p className="error-msg" role="alert">{directory.error.message}</p>}
      {directory.data && rows.length === 0 && <p>{query ? 'Организации не найдены.' : 'В справочнике пока нет организаций.'}</p>}
      {rows.length > 0 && <div className="table-wrap"><table className="data-table directory-table">
        <thead><tr><th>Наименование организации</th><th>ИНН</th><th>Адреса установки ККТ</th><th>Контактное лицо</th><th>Телефон</th><th>Доп. телефон</th>{canManage && <th>Действия</th>}</tr></thead>
        <tbody>{rows.map((organization) => <tr key={organization.id}>
          <td><strong>{organization.name}</strong></td><td>{organization.inn || '—'}</td>
          <td>{organization.addresses.length ? <ul className="directory-addresses">{organization.addresses.map((entry) => <li key={entry.id}>{entry.address}</li>)}</ul> : '—'}</td>
          <td>{organization.contact_name || '—'}</td><td>{organization.phone || '—'}</td><td>{organization.phone_extra || '—'}</td>
          {canManage && <td><button className="btn btn-sm" onClick={() => setEditing(organization)}>Открыть карточку</button></td>}
        </tr>)}</tbody>
      </table></div>}
    </div>
  );
}
