import type { NaryadEvent, NaryadDetail, PublicExecutor, WorkType } from '@service-desk/shared';
import { NaryadHistory } from './NaryadHistory.tsx';
import { NaryadDetails } from './NaryadDetails.tsx';

interface Props {
  naryad: NaryadDetail;
  executor: PublicExecutor | null | undefined;
  wtMap: Map<number, WorkType>;
  actorName: (event: NaryadEvent) => string | undefined;
}

export function NaryadInfo({ naryad: n, executor, wtMap, actorName }: Props) {
  return (
    <div>
      <div className="card">
        <NaryadDetails naryad={n} executor={executor}/>

        {n.description && (
          <>
            <div className="section-title">Заметки</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{n.description}</div>
          </>
        )}

        {n.resolution && (
          <>
            <div className="section-title">Что сделано</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{n.resolution}</div>
          </>
        )}

        {n.cancel_reason && (
          <>
            <div className="section-title">Причина отмены</div>
            <div>{n.cancel_reason}</div>
          </>
        )}
      </div>

      {n.work_items?.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="section-title" style={{ margin: '0 0 6px', border: 0, padding: 0 }}>Виды работ</div>
          <table>
            <thead><tr><th>Вид работ</th><th style={{ width: 60 }}>Кол-во</th><th style={{ width: 80 }}>Коэфф.</th></tr></thead>
            <tbody>
              {n.work_items.map((wi) => {
                const wt = wtMap.get(wi.work_type_id);
                return (
                  <tr key={wi.id}>
                    <td>{wt?.name || `#${wi.work_type_id}`}</td>
                    <td>{wi.qty}</td>
                    <td>{wi.coefficient}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
     <NaryadHistory actorName={actorName} events={n.events}/>
    </div>
  );
}
