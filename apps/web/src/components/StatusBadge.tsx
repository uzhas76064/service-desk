const LABELS: Record<string, string> = {
  new: 'Новый',
  assigned: 'Назначен',
  accepted: 'Принят',
  in_progress: 'В работе',
  on_hold: 'Отложен',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge badge-${status}`}>{LABELS[status] || status}</span>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority !== 'urgent') return null;
  return <span className="badge badge-urgent">Срочный</span>;
}

export { LABELS as STATUS_LABELS };
