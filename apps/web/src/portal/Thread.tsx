import { useState, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { PortalDetail } from '@service-desk/shared';
import { call, date, upload } from './api.js';
export function Thread({
  data,
  path,
  staff = false,
  refresh,
}: {
  data: PortalDetail;
  path: string;
  staff?: boolean;
  refresh: () => Promise<unknown>;
}) {
  const [message, setMessage] = useState(''),
    [question, setQuestion] = useState(false),
    [file, setFile] = useState<File | null>(null);
  const operation = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const send = useMutation({
    mutationFn: async () => {
      if (file) {
        await upload(path, file);
        setFile(null);
        if (input.current) input.current.value = '';
      }
      if (message.trim()) {
        await call(path + '/messages', 'POST', {
          operation: (operation.current ??= crypto.randomUUID()),
          text: message.trim(),
          kind: staff ? (question ? 'question' : 'staff') : 'customer',
        });
        operation.current = null;
        setMessage('');
        setQuestion(false);
      }
    },
    onSettled: async () => {
      await refresh();
    },
  });
  const active = !['done', 'cancelled', 'draft', 'pending'].includes(data.status);
  return (
    <section className={staff ? 'card' : 'paper'}>
      <h2>{staff ? 'Переписка с клиентом' : 'История и сообщения'}</h2>
      {data.entries.length ? (
        <ol className="portal-history">
          {data.entries.map((e) => (
            <li key={e.id}>
              <small>
                {date(e.created)} ·{' '}
                {
                  {
                    status: 'Статус',
                    question: 'Запрос сервисной службы',
                    staff: 'Сервисная служба',
                    customer: 'Клиент',
                    file: 'Документ',
                  }[e.kind]
                }
              </small>
              <p className="multiline">{e.text}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p>История пока пуста.</p>
      )}
      <h3>Документы</h3>
      {data.files.length ? (
        <ul>
          {data.files.map((f) => (
            <li key={f.id}>
              <a href={path + '/files/' + f.id}>{f.name}</a> · {Math.ceil(f.size / 1024)} КБ
            </li>
          ))}
        </ul>
      ) : (
        <p>Документов пока нет.</p>
      )}
      {(active || staff) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!send.isPending) send.mutate();
          }}
        >
          <label>
            {staff ? 'Публичное сообщение клиенту' : 'Сообщение сервисной службе'}
            <textarea
              value={message}
              maxLength={4000}
              rows={3}
              onChange={(e) => {
                operation.current = null;
                setMessage(e.target.value);
              }}
            />
          </label>
          {staff && active && (
            <label>
              <input
                type="checkbox"
                checked={question}
                onChange={(e) => setQuestion(e.target.checked)}
              />{' '}
              Требуется ответ клиента
            </label>
          )}
          {active && (
            <label>
              Приложить документ (PDF, JPEG, PNG до 2 МБ)
              <input
                type="file"
                ref={input}
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
          {send.error && <p role="alert">{send.error.message}</p>}
          <button disabled={send.isPending || (!message.trim() && !file)}>Отправить</button>
        </form>
      )}
    </section>
  );
}
