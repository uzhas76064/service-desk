import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.js';

const TARGET_FIELDS: Record<string, string> = {
  title: 'Название',
  org_name: 'Организация',
  address: 'Адрес',
  phone: 'Телефон',
  contact_name: 'Контакт',
  planned_date: 'Дата',
  planned_time: 'Время',
  description: 'Описание',
  kkt_model: 'Модель ККТ',
  kkt_serial: 'Серийный №',
  priority: 'Приоритет',
  is_onsite: 'Выезд',
};

type Step = 'upload' | 'mapping' | 'running' | 'result';

export function ImportPage() {
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  const batchesQuery = useQuery({
    queryKey: ['import-batches'],
    queryFn: () => api.import.batches(),
  });

  async function handleParse() {
    if (!file) return;
    setError('');
    try {
      const res = await api.import.parse(file);
      setHeaders(res.headers);
      setPreview(res.preview);
      setMapping(res.suggestedMapping);
      setStep('mapping');
    } catch (e: any) {
      setError(e.message || 'Ошибка разбора файла');
    }
  }

  async function handleRun() {
    if (!file) return;
    setError('');
    setStep('running');
    try {
      const res = await api.import.run(file, mapping);
      setResult(res);
      setStep('result');
      batchesQuery.refetch();
    } catch (e: any) {
      setError(e.message || 'Ошибка импорта');
      setStep('mapping');
    }
  }

  function reset() {
    setStep('upload');
    setFile(null);
    setHeaders([]);
    setPreview([]);
    setMapping({});
    setResult(null);
    setError('');
  }

  return (
    <div>
      <div className="page-header">
        <h1>Импорт</h1>
      </div>

      {error && <div className="error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {step === 'upload' && (
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ margin: '0 0 16px' }}>Загрузите файл Excel или CSV</h3>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.tsv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={handleParse} disabled={!file}>
              Разобрать
            </button>
          </div>
        </div>
      )}

      {step === 'mapping' && (
        <div>
          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 16px' }}>Сопоставление колонок</h3>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Колонка файла</th>
                  <th>Поле наряда</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((h) => (
                  <tr key={h}>
                    <td>{h}</td>
                    <td>
                      <select
                        className="form-input"
                        value={mapping[h] || ''}
                        onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })}
                      >
                        <option value="">— пропустить —</option>
                        {Object.entries(TARGET_FIELDS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.length > 0 && (
            <div className="card" style={{ padding: 24, marginBottom: 16, overflowX: 'auto' }}>
              <h3 style={{ margin: '0 0 16px' }}>Предпросмотр (первые 5 строк)</h3>
              <table className="data-table" style={{ width: '100%', fontSize: 12 }}>
                <thead>
                  <tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.map((row, i) => (
                    <tr key={i}>
                      {headers.map((h) => <td key={h}>{row[h]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={reset}>Назад</button>
            <button className="btn btn-primary" onClick={handleRun}
              disabled={!Object.values(mapping).includes('title')}>
              Импортировать
            </button>
          </div>
          {!Object.values(mapping).includes('title') && (
            <div className="error-msg" style={{ marginTop: 8 }}>Назначьте хотя бы колонку «Название»</div>
          )}
        </div>
      )}

      {step === 'running' && (
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <div className="loading">Импорт...</div>
        </div>
      )}

      {step === 'result' && result && (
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
                  {result.errors.map((e: any, i: number) => (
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
          <button className="btn btn-primary" onClick={reset}>Новый импорт</button>
        </div>
      )}

      {batchesQuery.data && batchesQuery.data.length > 0 && step === 'upload' && (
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
              {batchesQuery.data.map((b: any) => (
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
      )}
    </div>
  );
}
