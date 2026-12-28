import type { ImportBatch } from '@service-desk/shared';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api.js';
import { MappingStep } from './MappingStep.js';
import { ImportResult } from './ImportResult.js';
import { ImportHistory } from './ImportHistory.js';

type Step = 'upload' | 'mapping' | 'running' | 'result';

export function ImportPage() {
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ImportBatch | null>(null);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка разбора файла');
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка импорта');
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
            accept=".xlsx,.csv,.tsv"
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
        <MappingStep
          headers={headers}
          preview={preview}
          mapping={mapping}
          onMappingChange={setMapping}
          onBack={reset}
          onRun={handleRun}
        />
      )}

      {step === 'running' && (
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <div className="loading">Импорт...</div>
        </div>
      )}

      {step === 'result' && result && (
        <ImportResult result={result} onReset={reset} />
      )}

      {step === 'upload' && batchesQuery.data && (
        <ImportHistory batches={batchesQuery.data} />
      )}
    </div>
  );
}
