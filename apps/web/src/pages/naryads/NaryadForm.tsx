import { useParams, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useFieldArray } from 'react-hook-form';
import { useEffect } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.js';
import { WorkItemsEditor } from './WorkItemsEditor.js';
import { OrganizationFields } from './OrganizationFields.js';
import { useAuth } from '../../auth.js';
import { Autocomplete } from '../../components/Autocomplete.js';

export interface FormValues {
  title: string;
  client_id: string;
  org_name: string;
  address: string;
  contact_name: string;
  phone: string;
  phone_extra: string;
  priority: 'normal' | 'urgent';
  description: string;
  is_onsite: boolean;
  in_settlement: boolean;
  executor_id: string;
  planned_date: string;
  planned_time: string;
  kkt_model: string;
  kkt_id: string;
  kkt_serial: string;
  template_id: string;
  work_items: { work_type_id: string; qty: number }[];
}

const DEFAULTS: FormValues = {
  title: '', client_id: '', org_name: '', address: '', contact_name: '', phone: '', phone_extra: '',
  priority: 'normal', description: '', is_onsite: false, in_settlement: true,
  executor_id: '', planned_date: '', planned_time: '', kkt_model: '', kkt_serial: '', kkt_id: '',
  template_id: '', work_items: [],
};

export function NaryadForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const copyId = sp.get('copy');
  const isEdit = !!id;
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();

  const { data: existing, isLoading: loadingExisting, isError: existingError } = useQuery({
    queryKey: ['naryad', id || copyId],
    queryFn: () => api.naryads.get(Number(id || copyId)),
    enabled: !!(id || copyId),
  });

  const { data: executors } = useQuery({ queryKey: ['executors'], queryFn: api.executors.list });
  const { data: workTypes } = useQuery({ queryKey: ['work-types'], queryFn: api.workTypes.list });
  const { data: templates } = useQuery({ queryKey: ['templates'], queryFn: api.templates.list });
  const directory = useQuery({ queryKey: ['organizations'], queryFn: api.organizations.list });
  const kkts = useQuery({ queryKey: ['kkts'], queryFn: api.kkts.list });

  const { register, handleSubmit, reset, control, setValue, watch, formState: { errors } } = useForm<FormValues>({
    defaultValues: DEFAULTS,
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'work_items' });

  useEffect(() => {
    if (!existing) return;
    const n = existing;
    reset({
      title: n.title || '',
      client_id: n.client_id ? String(n.client_id) : '',
      org_name: n.org_name || '',
      address: n.address || '',
      contact_name: n.contact_name || '',
      phone: n.phone || '',
      phone_extra: n.phone_extra || '',
      priority: n.priority || 'normal',
      description: n.description || '',
      is_onsite: !!n.is_onsite,
      in_settlement: n.in_settlement !== false,
      executor_id: isEdit && n.executor_id ? String(n.executor_id) : '',
      planned_date: isEdit ? n.planned_date || '' : '',
      planned_time: isEdit ? n.planned_time?.slice(0, 5) || '' : '',
      kkt_model: n.kkt_model || '',
      kkt_id: n.kkt_id ? String(n.kkt_id) : '',
      kkt_serial: n.kkt_serial || '',
      template_id: '',
      work_items: (n.work_items || []).map((wi: any) => ({
        work_type_id: String(wi.work_type_id),
        qty: wi.qty,
      })),
    });
  }, [existing, isEdit, reset]);

  const createMut = useMutation({
    mutationFn: (data: any) => api.naryads.create(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['naryads'] });
      toast({ title: 'Наряд создан', type: 'success' });
      nav(`/naryads/${res.id}`);
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  const updateMut = useMutation({
    mutationFn: (data: any) => api.naryads.update(Number(id), data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['naryad', id] });
      qc.invalidateQueries({ queryKey: ['naryads'] });
      toast({ title: 'Наряд сохранён', type: 'success' });
      nav(`/naryads/${id}`);
    },
    onError: (e: Error) => toast({ title: 'Ошибка', message: e.message, type: 'error' }),
  });

  function applyTemplate(tid: string) {
    const tpl = templates?.find((t: any) => t.id === Number(tid));
    if (!tpl?.payload) return;
    const p = tpl.payload as Record<string, any>;
    if (p.title) setValue('title', p.title);
    if (p.org_name) {
      setValue('client_id', '');
      setValue('org_name', p.org_name);
    }
    if (p.address) setValue('address', p.address);
    if (p.kkt_model) {
      setValue('kkt_id', '');
      setValue('kkt_model', p.kkt_model);
    }
    if (p.is_onsite != null) setValue('is_onsite', p.is_onsite);
    if (p.work_items) setValue('work_items', p.work_items.map((wi: any) => ({
      work_type_id: String(wi.work_type_id), qty: wi.qty || 1,
    })));
  }

  function onSubmit(vals: FormValues) {
    const payload: any = {
      ...vals,
      client_id: vals.client_id ? Number(vals.client_id) : null,
      kkt_id: vals.kkt_id ? Number(vals.kkt_id) : null,
      executor_id: vals.executor_id ? Number(vals.executor_id) : null,
      work_items: vals.work_items.map((wi) => ({
        work_type_id: Number(wi.work_type_id),
        qty: wi.qty,
      })),
    };
    if (!payload.planned_date) payload.planned_date = null;
    if (!payload.planned_time) payload.planned_time = null;
    ['org_name', 'address', 'contact_name', 'phone', 'phone_extra', 'description', 'kkt_model', 'kkt_serial'].forEach((k) => {
      if (!payload[k]) payload[k] = null;
    });
    delete payload.template_id;

    if (isEdit) {
      payload.version = existing?.version;
      updateMut.mutate(payload);
    } else {
      createMut.mutate(payload);
    }
  }

  const isPending = createMut.isPending || updateMut.isPending;
  if (loadingExisting) return <p className="loading">Загрузка наряда…</p>;
  if (existingError) return <p className="error-msg" role="alert">Не удалось загрузить наряд.</p>;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button className="btn btn-sm" onClick={() => nav(-1 as any)}>← Назад</button>
        <h2 style={{ margin: 0, color: 'var(--st)' }}>
          {isEdit ? `Редактирование наряда №${id}` : copyId ? 'Копия наряда' : 'Новый наряд'}
        </h2>
      </div>

      {!isEdit && templates && templates.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <select className="form-input" style={{ width: 'auto' }}
            value="" onChange={(e) => { if (e.target.value) applyTemplate(e.target.value); }}>
            <option value="">Заполнить из шаблона...</option>
            {templates.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="naryad-form-grid">
          <div className="card">
            <div className="form-group">
              <label className="form-label">Описание</label>
              <input className="form-input" {...register('title')} />
              {errors.title && <div className="form-error">{errors.title.message}</div>}
            </div>
            {directory.error && <p role="alert">Справочник организаций недоступен. Можно ввести данные вручную.</p>}
            <OrganizationFields organizations={directory.data ?? []} clientId={watch('client_id')}
              orgName={watch('org_name')} address={watch('address')} setValue={setValue} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="form-group">
                <label className="form-label">Контактное лицо</label>
                <input className="form-input" {...register('contact_name')} />
              </div>
              <div className="form-group">
                <label className="form-label">Телефон *</label>
                <input className="form-input" {...register('phone')} placeholder="+7..." />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Доп. телефоны</label>
              <input className="form-input" {...register('phone_extra')} />
            </div>
            <div className="form-group">
              <label className="form-label">Заметки</label>
              <textarea className="form-input" rows={3} {...register('description')} />
            </div>
          </div>

          <div>
            <div className="card">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="form-group">
                  <label className="form-label">Дата</label>
                  <input className="form-input" type="date" {...register('planned_date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Время</label>
                  <input className="form-input" type="time" {...register('planned_time')} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Приоритет</label>
                <select className="form-input" {...register('priority')}>
                  <option value="normal">Обычный</option>
                  <option value="urgent">Срочный</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Исполнитель</label>
                <select className="form-input" {...register('executor_id')}>
                  <option value="">— не назначен —</option>
                  {(executors || []).map((e: any) => (
                    <option key={e.id} value={e.id}>
                      {e.full_name}{e.status === 'disabled' ? ' (отключён)' : e.status === 'pending' ? ' (ожидает подтверждения)' : e.status === 'invited' ? ' (приглашён)' : ''}
                    </option>
                  ))}
                </select>
                {user?.executor_id != null && (
                  <button type="button" className="btn btn-sm" onClick={() => setValue('executor_id', String(user.executor_id), { shouldDirty: true })}>
                    Назначить себе
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
                  <input type="checkbox" {...register('is_onsite')} /> Выезд
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
                  <input type="checkbox" {...register('in_settlement')} /> В расчёт
                </label>
              </div>
            </div>

            <div className="card" style={{ marginTop: 8 }}>
              {kkts.error && <p role="alert">Список ККТ недоступен. Можно ввести название вручную.</p>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Autocomplete label="ККТ" value={watch('kkt_model')} maxLength={100} placeholder="Название ККТ"
                  options={(kkts.data ?? []).map((entry) => ({ id: String(entry.id), label: entry.name }))}
                  onChange={(value) => { setValue('kkt_model', value, { shouldDirty: true }); setValue('kkt_id', '', { shouldDirty: true }); }}
                  onSelect={(option) => { setValue('kkt_model', option.label, { shouldDirty: true }); setValue('kkt_id', option.id, { shouldDirty: true }); }} />
                <div className="form-group">
                  <label className="form-label">Серийный №</label>
                  <input className="form-input" {...register('kkt_serial')} />
                </div>
              </div>
            </div>

            <WorkItemsEditor
              fields={fields}
              append={append}
              remove={remove}
              register={register}
              workTypes={workTypes || []}
            />
          </div>
        </div>

        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary" disabled={isPending}>
            {isPending ? 'Сохранение...' : isEdit ? 'Сохранить' : 'Создать наряд'}
          </button>
          <button type="button" className="btn" onClick={() => nav(-1 as any)}>Отмена</button>
        </div>
      </form>
    </div>
  );
}
