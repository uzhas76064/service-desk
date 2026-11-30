import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Profile } from '@service-desk/shared';
import { call, endpoint } from './api.js';
export function Login({ onLogin }: { onLogin: (p: Profile) => void }) {
  const [login, setLogin] = useState(''),
    [password, setPassword] = useState('');
  const auth = useMutation({
    mutationFn: () => call<Profile>(endpoint + '/login', 'POST', { login, password }),
    onSuccess: onLogin,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    auth.mutate();
  }
  return (
    <main className="portal-login">
      <section>
        <div className="portal-brand">
          <b>Д</b> Дивизион
        </div>
        <h1>Личный кабинет</h1>
        <p>Обслуживание контрольно-кассовой техники</p>
        <form onSubmit={submit}>
          <label>
            Логин
            <input
              required
              autoComplete="username"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </label>
          <label>
            Пароль
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {auth.error && <p role="alert">{auth.error.message}</p>}
          <button className="primary" disabled={auth.isPending}>
            Войти
          </button>
        </form>
      </section>
    </main>
  );
}
export function Account({ profile: p }: { profile: Profile }) {
  return (
    <>
      <h1>Мой профиль</h1>
      <section className="paper">
        <h2>{p.organization}</h2>
        <dl>
          <dt>ИНН</dt>
          <dd>{p.inn}</dd>
          <dt>Адрес</dt>
          <dd>{p.address || 'Не указан'}</dd>
          <dt>Представитель</dt>
          <dd>{p.contact}</dd>
          <dt>Телефон</dt>
          <dd>{p.phone}</dd>
        </dl>
      </section>
      <section className="paper">
        <h2>Моя техника</h2>
        {p.equipment.length ? (
          p.equipment.map((k) => (
            <div className="equipment" key={k.id}>
              <strong>{k.model}</strong>
              <span>Серийный номер {k.serial}</span>
              {k.fn && <span>ФН {k.fn}</span>}
              {k.ofd && <span>ОФД {k.ofd}</span>}
            </div>
          ))
        ) : (
          <p>В профиле пока нет зарегистрированных касс.</p>
        )}
      </section>
    </>
  );
}
