import type { ImportBatch } from '@service-desk/shared';
interface Props {
  batches: ImportBatch[];
}

export function ImportHistory({ batches }: Props) {
  if (batches.length === 0) return null;

  return (
    <div className="card" style={{ padding: 24, marginTop: 24 }}>
      <h3 style={{ margin: '0 0 16px' }}>История импортов</h3>
      <table className="data-table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>ID</th>
            <th>Файл</th>
            <th>Всего</th>
            <th>OK</th>
            <th>Ошибки</th>
            <th>Дата</th>
          </tr>
        </thead>
        <tbody>
          {batches.map((b) => (
            <tr key={b.id}>
              <td>{b.id}</td>
              <td>{b.filename}</td>
              <td>{b.rows_total}</td>
              <td>{b.rows_ok}</td>
              <td>{b.rows_failed}</td>
              <td>{new Date(b.created_at).toLocaleString('ru')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
