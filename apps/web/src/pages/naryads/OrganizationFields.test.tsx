import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { expect, it } from 'vitest';
import type { Organization } from '@service-desk/shared';
import type { FormValues } from './NaryadForm.js';
import { OrganizationFields } from './OrganizationFields.js';

const organizations: Organization[] = [
  { id: 1, name: 'Первая', inn: '0000000001', contact_name: 'Первый контакт', phone: '+79990000001', phone_extra: '+79990000002',
    addresses: [{ id: 1, address: 'Лесная, 1' }, { id: 2, address: 'Лесная, 2' }] },
  { id: 2, name: 'Вторая', inn: null, contact_name: null, phone: null, phone_extra: null,
    addresses: [{ id: 3, address: 'Садовая, 3' }] },
];

function Form() {
  const { register, setValue, watch } = useForm<FormValues>({
    defaultValues: { client_id: '', org_name: 'Архивная', address: 'Старая, 1', contact_name: '', phone: '', phone_extra: '' },
  });
  return <>
    <OrganizationFields organizations={organizations} clientId={watch('client_id')} orgName={watch('org_name')}
      address={watch('address')} setValue={setValue} />
    <input aria-label="Контактное лицо" {...register('contact_name')} />
    <input aria-label="Телефон" {...register('phone')} />
    <input aria-label="Доп. телефон" {...register('phone_extra')} />
    <output data-testid="client-id">{watch('client_id')}</output>
  </>;
}

it('ищет организацию по ИНН, подставляет контакты и предлагает только её адреса', () => {
  render(<Form />);
  const organization = screen.getByRole('combobox', { name: /^Организация/ });
  expect(organization).toHaveValue('Архивная');
  expect(screen.getByRole('combobox', { name: 'Адрес установки ККТ' })).toHaveValue('Старая, 1');
  fireEvent.change(organization, { target: { value: '0000000001' } });
  expect(screen.queryByRole('option', { name: 'Вторая' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: /Первая/ }));
  expect(screen.getByTestId('client-id')).toHaveTextContent('1');
  expect(screen.getByLabelText('Контактное лицо')).toHaveValue('Первый контакт');
  expect(screen.getByLabelText('Телефон')).toHaveValue('+79990000001');
  expect(screen.getByLabelText('Доп. телефон')).toHaveValue('+79990000002');
  const address = screen.getByRole('combobox', { name: 'Адрес установки ККТ' });
  fireEvent.focus(address);
  expect(screen.queryByRole('option', { name: 'Садовая, 3' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: 'Лесная, 2' }));
  expect(address).toHaveValue('Лесная, 2');
  fireEvent.change(organization, { target: { value: 'Вторая' } });
  expect(screen.getByTestId('client-id')).toBeEmptyDOMElement();
  expect(screen.getByLabelText('Телефон')).toHaveValue('');
  fireEvent.keyDown(organization, { key: 'Enter' });
  expect(address).toHaveValue('Садовая, 3');
  expect(screen.getByTestId('client-id')).toHaveTextContent('2');
  fireEvent.change(address, { target: { value: 'Новый адрес' } });
  expect(address).toHaveValue('Новый адрес');
});
