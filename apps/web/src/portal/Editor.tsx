import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  emptyDraft,
  requestTypes,
  submissionSchema,
  type Draft,
  type PortalDetail,
  type Profile,
} from '@service-desk/shared';
import { call, endpoint, loadDetail, requests, upload } from './api.js';

export function Editor({ profile, existing }: { profile: Profile; existing?: PortalDetail }) {
  const [draft, setDraft] = useState<Draft>(
    existing?.draft ?? { ...emptyDraft, equipment: profile.equipment[0]?.id ?? null },
  );
  const [preview, setPreview] = useState(false),
    [error, setError] = useState(''),
    [files, setFiles] = useState<File[]>([]);
  const id = useRef(existing?.id ?? crypto.randomUUID()),
    version = useRef(existing?.version);
  const sent = useRef(new Set<File>()),
    nav = useNavigate(),
    qc = useQueryClient();
  const types = useQuery({
    queryKey: ['types'],
    queryFn: () => call<typeof requestTypes>(endpoint + '/types'),
  });
  const machine = profile.equipment.find((e) => e.id === draft.equipment);
  function change<K extends keyof Draft>(k: K, v: Draft[K]) {
    setDraft((d) => ({ ...d, [k]: v }));
    setError('');
  }
  const save = useMutation({
    mutationFn: async (submit: boolean) => {
      const current = await (version.current === undefined
        ? Promise.resolve(null)
        : loadDetail(id.current));
      if (current && current.status !== 'draft') return;
      if (version.current === undefined) {
        const res = await call<{ version: number }>(requests, 'POST', { id: id.current, draft });
        version.current = res.version;
      }
      const path = requests + '/' + id.current;
      const remote = current ?? (await loadDetail(id.current));
      if (remote.status !== 'draft') return;
      if (
        Object.keys(draft).every((k) => draft[k as keyof Draft] === remote.draft[k as keyof Draft])
      )
        version.current = remote.version;
      else {
        const updated = await call<{ version: number }>(path, 'PUT', {
          draft,
          version: version.current,
        });
        version.current = updated.version;
      }
      for (const f of files) {
        if (!sent.current.has(f)) {
          await upload(path, f);
          sent.current.add(f);
        }
      }
      if (submit) await call(path + '/submit', 'POST', { version: version.current });
    },
    onSuccess: async (_, submit) => {
      await qc.invalidateQueries({ queryKey: ['requests'] });
      await qc.invalidateQueries({ queryKey: ['request', id.current] });
      nav('/requests/' + id.current, {
        replace: true,
        state: { notice: submit ? 'Заявка отправлена' : 'Черновик сохранён', view: true },
      });
    },
  });
  function review() {
    const valid = submissionSchema.safeParse(draft);
    if (!valid.success) {
      setError(!draft.type ? 'Выберите тип работ' : 'Опишите проблему минимум в 10 символах');
      return;
    }
    setPreview(true);
    setError('');
  }
  return (
    <>
      <h1>
        {preview ? 'Проверьте заявку' : existing ? 'Редактирование черновика' : 'Новая заявка'}
      </h1>
      <form
        className="paper p-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) {
            if (preview) save.mutate(true);
            else review();
          }
        }}
      >
        {preview ? (
          <>
            <h2>{draft.type}</h2>
            <dl>
              <dt>Организация</dt>
              <dd>{profile.organization}</dd>
              <dt>Контакт</dt>
              <dd>
                {profile.contact} · {profile.phone}
              </dd>
              <dt>Техника</dt>
              <dd>{machine ? machine.model + ' · ' + machine.serial : 'Не указана'}</dd>
              <dt>Приоритет</dt>
              <dd>{draft.priority === 'urgent' ? 'Аварийная · 4 часа' : 'Плановая · 24 часа'}</dd>
            </dl>
            <p className="multiline">{draft.problem}</p>
            <h3>Документы</h3>
            <p>
              {[...(existing?.files.map((f) => f.name) ?? []), ...files.map((f) => f.name)].join(
                ', ',
              ) || 'Нет документов'}
            </p>
          </>
        ) : (
          <>
            <h2>Обслуживание ККТ</h2>
            <p>
              {profile.organization} · {profile.contact} · {profile.phone}
            </p>
            <label>
              Тип работ
              <select
                value={draft.type ?? ''}
                onChange={(e) => change('type', e.target.value as Draft['type'])}
              >
                <option value="">Выберите тип работ</option>
                {types.data?.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {types.error && <p role="alert">{types.error.message}</p>}
            <label>
              Касса
              <select
                value={draft.equipment ?? ''}
                onChange={(e) => change('equipment', e.target.value || null)}
              >
                <option value="">Без привязки к кассе</option>
                {profile.equipment.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.model} · {k.serial}
                  </option>
                ))}
              </select>
            </label>
            {machine && (
              <small>
                {[machine.fn && 'ФН ' + machine.fn, machine.ofd && 'ОФД ' + machine.ofd]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
            <label>
              Приоритет
              <select
                value={draft.priority}
                onChange={(e) => change('priority', e.target.value as Draft['priority'])}
              >
                <option value="normal">Плановая · 24 часа</option>
                <option value="urgent">Аварийная · 4 часа</option>
              </select>
            </label>
            <label>
              Описание проблемы
              <textarea
                rows={5}
                maxLength={4000}
                placeholder="Что произошло с кассой?"
                value={draft.problem}
                onChange={(e) => change('problem', e.target.value)}
              />
              <small>От 10 до 4000 символов</small>
            </label>
            <label>
              Документы
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                multiple
                onChange={(e) => setFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])])}
              />
              <small>PDF, JPEG или PNG, до 2 МБ каждый</small>
            </label>
            {existing?.files.map((f) => (
              <small key={f.id}>{f.name}</small>
            ))}
            {files.map((f, i) => (
              <div key={i}>
                {f.name}{' '}
                <button
                  type="button"
                  disabled={sent.current.has(f)}
                  onClick={() => setFiles(files.filter((_, n) => i !== n))}
                >
                  Убрать
                </button>
              </div>
            ))}
          </>
        )}
        {(error || save.error) && <p role="alert">{error || save.error?.message}</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={save.isPending}>
            {preview ? 'Отправить заявку' : 'Предварительный просмотр'}
          </button>
          {preview ? (
            <button type="button" onClick={() => setPreview(false)} disabled={save.isPending}>
              Вернуться к форме
            </button>
          ) : (
            <button type="button" disabled={save.isPending} onClick={() => save.mutate(false)}>
              Сохранить черновик
            </button>
          )}
        </div>
      </form>
    </>
  );
}
