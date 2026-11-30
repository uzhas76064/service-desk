import { useState } from 'react';
import { useAuth } from '../auth.js';

export function Login() {
  const { login } = useAuth();
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setPending(true);
    try {
      await login(form.login, form.password);
    } catch (err: any) {
      setError(err.message || 'Ошибка входа');
    } finally {
      setPending(false);
    }
  }

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: 'var(--mid)' }}>
      <form onSubmit={handleSubmit} style={{ width: 320 }}>
        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ margin: '0 0 16px', color: 'var(--st)', textAlign: 'center' }}>Наряды ККТ</h2>
          {error && <div className="error-msg" style={{ marginBottom: 12 }}>{error}</div>}
          <div className="form-group">
            <label className="form-label">Логин</label>
            <input className="form-input" value={form.login} autoFocus
              onChange={(e) => setForm({ ...form, login: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Пароль</label>
            <input className="form-input" type="password" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: 8 }} disabled={pending}>
            {pending ? 'Вход...' : 'Войти'}
          </button>
          <p style={{marginBottom:0}}><a href="/portal/">Личный кабинет клиента</a></p>
        </div>
      </form>
    </div>
  );
}
