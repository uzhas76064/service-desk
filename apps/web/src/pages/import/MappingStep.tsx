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

interface Props {
  headers: string[];
  preview: Record<string, string>[];
  mapping: Record<string, string>;
  onMappingChange: (mapping: Record<string, string>) => void;
  onBack: () => void;
  onRun: () => void;
}

export function MappingStep({ headers, preview, mapping, onMappingChange, onBack, onRun }: Props) {
  const hasTitleMapping = Object.values(mapping).includes('title');

  return (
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
                    onChange={(e) => onMappingChange({ ...mapping, [h]: e.target.value })}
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
        <button className="btn" onClick={onBack}>Назад</button>
        <button className="btn btn-primary" onClick={onRun} disabled={!hasTitleMapping}>
          Импортировать
        </button>
      </div>
      {!hasTitleMapping && (
        <div className="error-msg" style={{ marginTop: 8 }}>Назначьте хотя бы колонку «Название»</div>
      )}
    </div>
  );
}
