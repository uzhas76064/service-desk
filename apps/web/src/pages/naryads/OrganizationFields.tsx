import { useId } from 'react';
import type { Organization } from '@service-desk/shared';
import type { UseFormRegister, UseFormSetValue } from 'react-hook-form';
import type { FormValues } from './NaryadForm.js';

interface Props {
  organizations: Organization[];
  clientId: string;
  address: string;
  register: UseFormRegister<FormValues>;
  setValue: UseFormSetValue<FormValues>;
}

export function OrganizationFields({ organizations, clientId, address, register, setValue }: Props) {
  const id = useId();
  const organization = organizations.find((entry) => String(entry.id) === clientId);
  const addresses = organization?.addresses ?? [];
  const selected = addresses.find((entry) => entry.address === address);
  const dirty = { shouldDirty: true };
  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor={id + '-organization'}>Организация*</label>
        <select id={id + '-organization'} className="form-input" value={organization?.id ?? ''}
          onChange={(event) => {
            const next = organizations.find((entry) => String(entry.id) === event.target.value);
            setValue('client_id', event.target.value, dirty);
            setValue('org_name', next?.name ?? '', dirty);
            setValue('address', '', dirty);
          }}>
          <option value="">Ввести вручную</option>
          {organizations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        {!organization && <input className="form-input" aria-label="Название организации" {...register('org_name')} />}
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={id + '-address'}>Адрес</label>
        {addresses.length > 0 && (
          <select id={id + '-address'} className="form-input" value={selected?.id ?? ''}
            onChange={(event) => {
              const next = addresses.find((entry) => String(entry.id) === event.target.value);
              setValue('address', next?.address ?? '', dirty);
            }}>
            <option value="">Ввести вручную</option>
            {addresses.map((entry) => <option key={entry.id} value={entry.id}>{entry.address}</option>)}
          </select>
        )}
        <input id={addresses.length ? undefined : id + '-address'} className="form-input"
          aria-label={addresses.length ? 'Адрес наряда' : undefined} {...register('address')} />
      </div>
    </>
  );
}
