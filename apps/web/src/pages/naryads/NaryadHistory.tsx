import { NaryadEvent } from '@service-desk/shared';

interface Props {
  events?: NaryadEvent[];
  actorName: (ev: NaryadEvent) => string | undefined;
  defaultOpen?: boolean;
}

export function NaryadHistory({ events, actorName, defaultOpen = false }: Props) {
  if (!events || events.length === 0) return null;

  return (
    <details className="card" style={{ marginTop: 8 }} open={defaultOpen}>
      <summary
        className="section-title"
        style={{
          margin: 0,
          border: 0,
          padding: 0,
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        История ({events.length})
      </summary>

      <ul className="timeline" style={{ marginTop: 8 }}>
        {[...events].reverse().map((ev) => (
          <li key={ev.id}>
            <strong>{ev.event_type}</strong>
            {ev.from_status && <> {ev.from_status} to {ev.to_status}</>}
            <div>
              Автор:{' '}
              {ev.actor_id != null
                ? actorName(ev)
                : ev.actor_type === 'system'
                  ? 'Система'
                  : 'Не указан'}
            </div>
            {ev.comment && <div style={{ fontSize: 12 }}>{ev.comment}</div>}
            <div className="time">{new Date(ev.created_at).toLocaleString('ru')}</div>
          </li>
        ))}
      </ul>
    </details>
  );
}
