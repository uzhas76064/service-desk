import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Autocomplete } from './Autocomplete.js';

function Field({ submit = () => {} }: { submit?: () => void }) {
  const [value, setValue] = useState('');
  return <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
    <Autocomplete label="ККТ" value={value} maxLength={100} onChange={setValue} onSelect={(option) => setValue(option.label)}
      options={[{ id: '1', label: 'Первая касса' }, { id: '2', label: 'Вторая касса' }]} />
    <button>Сохранить</button>
  </form>;
}

it('фильтрует без учёта регистра и выбирает подсказку клавиатурой без отправки формы', () => {
  const submit = vi.fn();
  render(<Field submit={submit} />);
  const field = screen.getByRole('combobox', { name: 'ККТ' });
  fireEvent.change(field, { target: { value: 'ВТОР' } });
  expect(screen.queryByRole('option', { name: 'Первая касса' })).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Вторая касса' })).toBeInTheDocument();
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(field).toHaveValue('Вторая касса');
  expect(field).toHaveAttribute('aria-expanded', 'false');
  expect(submit).not.toHaveBeenCalled();
});

it('раскрывает весь список кнопкой, обрабатывает стрелки, Escape и ручной ввод', () => {
  render(<Field />);
  const field = screen.getByRole('combobox', { name: 'ККТ' });
  fireEvent.change(field, { target: { value: 'Незнакомая' } });
  expect(screen.getByText(/Нет вариантов/)).toBeInTheDocument();
  fireEvent.keyDown(field, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Показать варианты: ККТ' }));
  expect(screen.getAllByRole('option')).toHaveLength(2);
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(screen.getByRole('option', { name: 'Первая касса' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(field, { key: 'ArrowUp' });
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(field).toHaveValue('Вторая касса');
  fireEvent.change(field, { target: { value: 'Своё название' } });
  fireEvent.blur(field, { relatedTarget: screen.getByRole('button', { name: 'Сохранить' }) });
  expect(field).toHaveAttribute('aria-expanded', 'false');
  expect(field).toHaveValue('Своё название');
});
