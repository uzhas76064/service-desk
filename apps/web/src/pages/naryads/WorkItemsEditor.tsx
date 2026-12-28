import type { WorkType } from '@service-desk/shared';
import type { UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { FormValues } from './NaryadForm.js';

interface Props {
  fields: UseFieldArrayReturn<FormValues, 'work_items'>['fields'];
  append: UseFieldArrayReturn<FormValues, 'work_items'>['append'];
  remove: UseFieldArrayReturn<FormValues, 'work_items'>['remove'];
  register: UseFormRegister<FormValues>;
  workTypes: WorkType[];
}

export function WorkItemsEditor({ fields, append, remove, register, workTypes }: Props) {
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontWeight: 600, fontSize: 13 }}>Виды работ *</span>
        <button type="button" className="btn btn-sm"
          onClick={() => append({ work_type_id: '', qty: 1 })}>+ Добавить</button>
      </div>
      {fields.map((f, i) => (
        <div key={f.id} style={{ display: 'flex', gap: 6, marginBottom: 4, alignItems: 'center' }}>
          <select className="form-input" style={{ flex: 1 }}
            {...register(`work_items.${i}.work_type_id`, { required: true })}>
            <option value="">— выберите —</option>
            {workTypes.filter((w) => w.active).map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <input className="form-input" type="number" min={1} style={{ width: 60 }}
            {...register(`work_items.${i}.qty`, { valueAsNumber: true, min: 1 })} />
          <button type="button" className="btn btn-sm btn-danger" onClick={() => remove(i)}>×</button>
        </div>
      ))}
      {fields.length === 0 && <div style={{ fontSize: 12, color: '#8a7a6a' }}>Нет видов работ</div>}
    </div>
  );
}
