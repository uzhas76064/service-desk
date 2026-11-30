import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Badge, closed } from './Overview.js';
import { Editor } from './Editor.js';
import { call, date, loadDetail, requests } from './api.js';
import { Thread } from './Thread.js';
export function Detail() {
  const { id = '' } = useParams(),
    location = useLocation(),
    qc = useQueryClient();
  const [confirm, ask] = useState(false);
  const q = useQuery({
    queryKey: ['request', id],
    queryFn: () => loadDetail(id),
    refetchInterval: 10000,
  });
  const path = requests + '/' + id,
    data = q.data;
  const through = data?.entries.filter((e) => e.unread).at(-1)?.id;
  useEffect(() => {
    if (through)
      void call(path + '/read', 'POST', { through })
        .then(() =>
          Promise.all([
            qc.invalidateQueries({ queryKey: ['notifications'] }),
            qc.invalidateQueries({ queryKey: ['requests'] }),
          ]),
        )
        .catch(() => {});
  }, [through, path, qc]);
  const cancel = useMutation({
    mutationFn: () => call(path + '/cancel', 'POST'),
    onSuccess: () => {
      ask(false);
      void q.refetch();
    },
  });
  if (q.error) return <p role="alert">{q.error.message}</p>;
  if (!data) return <p>Загружаем заявку…</p>;
  if (location.pathname.endsWith('/edit') && data.status === 'draft')
    return <Editor key={data.id} existing={data} profile={data.profile} />;
  const machine = data.profile.equipment.find((k) => k.id === data.draft.equipment);
  return (
    <>
      <Link to="/requests">← Мои заявки</Link>
      <header className="p-heading">
        <h1>{data.number || 'Заявка'}</h1>
        <Badge status={data.status} />
      </header>
      {location.state?.notice && <p role="status">{location.state.notice}</p>}
      {data.deliveryHelp && (
        <p role="status">Заявка сохранена. Сервисная служба проверяет передачу данных.</p>
      )}
      {data.status === 'pending' && <p>Сведения сохранены. Номер появится после регистрации.</p>}
      <section className="paper">
        <h2>{data.type || 'Тип работ не выбран'}</h2>
        <p className="multiline">{data.problem || 'Описание не заполнено'}</p>
        <dl>
          <dt>Организация</dt>
          <dd>{data.profile.organization}</dd>
          <dt>Контакт</dt>
          <dd>
            {data.profile.contact} · {data.profile.phone}
          </dd>
          <dt>Касса</dt>
          <dd>{machine ? machine.model + ' · ' + machine.serial : 'Не указана'}</dd>
          <dt>Приоритет</dt>
          <dd>{data.priority === 'urgent' ? 'Аварийная' : 'Плановая'}</dd>
          <dt>Создана</dt>
          <dd>{date(data.created)}</dd>
          {data.engineer && (
            <>
              <dt>Инженер</dt>
              <dd>{data.engineer}</dd>
            </>
          )}
          {data.deadline && (
            <>
              <dt>Срок обслуживания</dt>
              <dd>{date(data.deadline)}</dd>
            </>
          )}
          {data.completed && (
            <>
              <dt>Завершена</dt>
              <dd>{date(data.completed)}</dd>
            </>
          )}
        </dl>
        {data.result && (
          <>
            <h3>{data.status === 'cancelled' ? 'Причина отмены' : 'Результат'}</h3>
            <p className="multiline">{data.result}</p>
          </>
        )}
        {data.status === 'draft' && (
          <Link className="primary" to={'/requests/' + id + '/edit'}>
            Продолжить заполнение
          </Link>
        )}
      </section>
      <Thread data={data} path={path} refresh={() => q.refetch()} />
      {data.number && !closed(data.status) && (
        <section className="p-support">
          {confirm ? (
            <>
              <p>Отправить запрос на отмену этой заявки?</p>
              <button disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                Подтвердить отмену
              </button>{' '}
              <button onClick={() => ask(false)}>Назад</button>
            </>
          ) : (
            <button onClick={() => ask(true)}>Отменить заявку</button>
          )}
          {cancel.isSuccess && <p role="status">Запрос на отмену отправлен</p>}
          {cancel.error && <p role="alert">{cancel.error.message}</p>}
        </section>
      )}
    </>
  );
}
