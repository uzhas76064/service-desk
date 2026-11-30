import { useEffect } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes } from 'react-router';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { Login, Account } from './Account.js';
import { Overview, Notifications } from './Overview.js';
import { Editor } from './Editor.js';
import { Detail } from './Detail.js';
import { call, endpoint, loadProfile, ResponseError } from './api.js';
import './portal.css';
const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
function Cabinet() {
  const qc = useQueryClient(),
    profile = useQuery({ queryKey: ['profile'], queryFn: loadProfile });
  const logout = useMutation({
    mutationFn: () => call(endpoint + '/logout', 'POST'),
    onSuccess: () => {
      qc.clear();
      window.location.assign('/portal/');
    },
  });
  useEffect(() => {
    const ended = () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'profile' });
      qc.setQueryData(['profile'], null);
    };
    window.addEventListener('portal-session-ended', ended);
    return () => window.removeEventListener('portal-session-ended', ended);
  }, [qc]);
  if (profile.isPending) return <p>Открываем личный кабинет…</p>;
  if (profile.error && !(profile.error instanceof ResponseError && profile.error.status === 401))
    return (
      <main>
        <h1>Кабинет временно недоступен</h1>
        <button onClick={() => profile.refetch()}>Повторить</button>
      </main>
    );
  if (!profile.data)
    return (
      <Login
        onLogin={(p) => {
          qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'profile' });
          qc.setQueryData(['profile'], p);
        }}
      />
    );
  const p = profile.data;
  return (
    <div className="portal-shell">
      <aside>
        <Link className="portal-brand" to="/">
          <b>Д</b> Дивизион
        </Link>
        <nav aria-label="Личный кабинет">
          <NavLink end to="/">
            Обзор
          </NavLink>
          <NavLink to="/requests">Мои заявки</NavLink>
          <NavLink to="/notifications">Уведомления</NavLink>
          <NavLink to="/profile">Мой профиль</NavLink>
        </nav>
        <div className="portal-user">
          <strong>{p.organization}</strong>
          <span>{p.contact}</span>
          <button disabled={logout.isPending} onClick={() => logout.mutate()}>
            Выйти
          </button>
          {logout.error && <p role="alert">{logout.error.message}</p>}
        </div>
      </aside>
      <main>
        <Routes>
          <Route index element={<Overview home />} />
          <Route path="requests" element={<Overview />} />
          <Route path="new" element={<Editor profile={p} />} />
          <Route path="requests/:id" element={<Detail />} />
          <Route path="requests/:id/edit" element={<Detail />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Account profile={p} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
export function Portal() {
  useEffect(() => {
    document.title = 'Личный кабинет ККТ · Дивизион';
  }, []);
  return (
    <div className="portal">
      <QueryClientProvider client={client}>
        <BrowserRouter basename="/portal">
          <Cabinet />
        </BrowserRouter>
      </QueryClientProvider>
    </div>
  );
}
