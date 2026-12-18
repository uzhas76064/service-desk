import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api.js';
import { Modal } from './Modal.js';

export function OrderNotifications({ userId }: { userId: number }) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const queryKey = ['order-notifications', userId];
  const { data, isPending, isError } = useQuery({
    queryKey,
    queryFn: api.notifications.list,
    refetchInterval: 15_000,
  });
  const read = useMutation({
    mutationFn: api.notifications.read,
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  const newest = data?.items[0]?.id;

  return (
    <>
      <button className="btn btn-sm" onClick={() => setOpen(true)}>
        Уведомления{data?.unread ? ` (${data.unread})` : ''}
      </button>
      {open && <Modal title="Уведомления" onClose={() => setOpen(false)}>
        {isPending && <p>Загрузка…</p>}
        {isError && <p role="alert">Не удалось загрузить уведомления</p>}
        {data?.items.length === 0 && <p>Уведомлений пока нет</p>}
        {data?.items.length ? (
          <ul className="order-notifications">
            {data.items.map((item) => (
              <li key={item.id}>
                <Link to={`/naryads/${item.naryad_id}`} onClick={() => setOpen(false)}>
                  {item.kind === 'assigned' ? 'Вам назначен наряд' : 'Новый наряд'} №{item.naryad_id}
                </Link>
                {!item.is_read && <span>Новое</span>}
              </li>
            ))}
          </ul>
        ) : null}
        {newest && !!data.unread && (
          <button className="btn btn-sm" disabled={read.isPending} onClick={() => read.mutate(newest)}>
            Отметить все прочитанными
          </button>
        )}
        {read.isError && <p role="alert">Не удалось отметить уведомления прочитанными</p>}
      </Modal>}
    </>
  );
}
