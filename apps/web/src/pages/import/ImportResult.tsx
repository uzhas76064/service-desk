import type { ImportBatch } from '@service-desk/shared';
interface Props {
  result: ImportBatch;
  onReset: () => void;
}

export function ImportResult({ result, onReset }: Props) {
  return (
    <div>
      <div className="card" style={{ padding: 24, marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 16px' }}>Результат</h3>
        <div style={{ display: 'flex', gap: 24, fontSize: 18 }}>
          <div>Всего строк: <b>{result.rows_total}</b></div>
          <div style={{ color: 'var(--ac)' }}>Импортировано: <b>{result.rows_ok}</b></div>
          <div style={{ color: 'var(--er)' }}>Ошибок: <b>{result.rows_failed}</b></div>
        </div>
      </div>
      {result.errors?.length > 0 && (
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 16px' }}>Ошибки</h3>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Строка</th>
                <th>Поле</th>
                <th>Ошибка</th>
              </tr>
            </thead>
            <tbody>
              {result.errors.map((e, i) => (
                <tr key={i}>
                  <td>{e.row}</td>
                  <td>{e.field || '—'}</td>
                  <td>{e.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button className="btn btn-primary" onClick={onReset}>Новый импорт</button>
    </div>
  );
}
