import type { Organization } from '@service-desk/shared';
import type { UseFormSetValue } from 'react-hook-form';
import type { FormValues } from './NaryadForm.js';
import { Autocomplete } from '../../components/Autocomplete.js';

interface Props {
  organizations: Organization[];
  clientId: string;
  orgName: string;
  address: string;
  setValue: UseFormSetValue<FormValues>;
}

export function OrganizationFields({ organizations, clientId, orgName, address, setValue }: Props) {
  const organization = organizations.find((entry) => String(entry.id) === clientId);
  const addresses = organization?.addresses ?? [];
  const dirty = { shouldDirty: true };
  return (
    <>
      <Autocomplete label="Организация*" value={orgName} maxLength={255} placeholder="Начните вводить название или ИНН"
        options={organizations.map((entry) => ({ id: String(entry.id), label: entry.name,
          detail: [entry.inn && `ИНН ${entry.inn}`, entry.contact_name].filter(Boolean).join(' · '), search: entry.inn ?? '' }))}
        onChange={(value) => {
          setValue('org_name', value, dirty);
          setValue('client_id', '', dirty);
          if (clientId) {
            setValue('address', '', dirty);
            setValue('contact_name', '', dirty);
            setValue('phone', '', dirty);
            setValue('phone_extra', '', dirty);
          }
        }}
        onSelect={(option) => {
          const next = organizations.find((entry) => String(entry.id) === option.id)!;
          setValue('client_id', option.id, dirty);
          setValue('org_name', next.name, dirty);
          setValue('contact_name', next.contact_name ?? '', dirty);
          setValue('phone', next.phone ?? '', dirty);
          setValue('phone_extra', next.phone_extra ?? '', dirty);
          setValue('address', next.addresses.length === 1 ? next.addresses[0].address : '', dirty);
        }} />
      <Autocomplete label="Адрес установки ККТ" value={address} maxLength={500}
        options={addresses.map((entry) => ({ id: String(entry.id), label: entry.address }))}
        onChange={(value) => setValue('address', value, dirty)}
        onSelect={(option) => setValue('address', option.label, dirty)} />
    </>
  );
}
