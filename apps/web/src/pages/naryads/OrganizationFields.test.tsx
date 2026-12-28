import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { expect, it } from 'vitest';
import type { FormValues } from './NaryadForm.js';
import { OrganizationFields } from './OrganizationFields.js';

const organizations = [
  { id: 1, name: 'Первая', addresses: [{ id: 1, address: 'Лесная, 1' }, { id: 2, address: 'Лесная, 2' }] },
  { id: 2, name: 'Вторая', addresses: [{ id: 3, address: 'Садовая, 3' }] },
];

function Form() {
  const { register, setValue, watch } = useForm<FormValues>({
    defaultValues: { client_id: '', org_name: 'Архивная', address: 'Старая, 1' },
  });
  return <OrganizationFields organizations={organizations} clientId={watch('client_id')}
    address={watch('address')} register={register} setValue={setValue} />;
}

it('сохраняет ручной адрес и меняет набор адресов при смене организации', () => {
  render(<Form />);
  expect(screen.getByRole('textbox', { name: 'Название организации' })).toHaveValue('Архивная');
  expect(screen.getByRole('textbox', { name: 'Адрес' })).toHaveValue('Старая, 1');
  const organization = screen.getByRole('combobox', { name: /^Организация/ });
  fireEvent.change(organization, { target: { value: '1' } });
  expect(screen.getByRole('option', { name: 'Лесная, 1' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Садовая, 3' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Адрес' }), { target: { value: '2' } });
  expect(screen.getByRole('textbox', { name: 'Адрес наряда' })).toHaveValue('Лесная, 2');
  fireEvent.change(organization, { target: { value: '2' } });
  expect(screen.getByRole('textbox', { name: 'Адрес наряда' })).toHaveValue('');
  expect(screen.getByRole('option', { name: 'Садовая, 3' })).toBeInTheDocument();
});
