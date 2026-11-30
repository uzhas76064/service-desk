import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { Login, Account } from './Account.js';
import { Overview, Notifications, closed } from './Overview.js';
import { Editor } from './Editor.js';
import { Detail } from './Detail.js';
import { emptyDraft } from '@service-desk/shared';
import { call, endpoint, loadList, loadProfile, requests, ResponseError } from './api.js';
import './portal.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
function Dialog({ title, children }: { title: string; children: ReactNode }) {
  const nav = useNavigate(),
    close = () => nav('/requests');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') nav('/requests');
      if (event.key === 'Tab') {
        const controls = panel.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]',
        );
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [nav]);
  return (
    <div className="mw on">
      <div className="mbg" onClick={close} />
      <div
        className="mod"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
      >
        <div className="mh">
          <h3>{title}</h3>
          <button className="ib" aria-label="Закрыть" onClick={close}>
            ✕
          </button>
        </div>
        <div className="mc">{children}</div>
      </div>
    </div>
  );
}
function Cabinet() {
  const qc = useQueryClient(),
    nav = useNavigate(),
    location = useLocation();
  const profile = useQuery({ queryKey: ['profile'], queryFn: loadProfile });
  const list = useQuery({
    queryKey: ['requests'],
    queryFn: loadList,
    enabled: !!profile.data,
    refetchInterval: 10000,
  });
  const notices = useQuery({
    queryKey: ['notifications'],
    queryFn: () => call<{ id: number; requestId: string }[]>(endpoint + '/notifications'),
    enabled: !!profile.data,
    refetchInterval: 10000,
  });
  const readAll = useMutation({
    mutationFn: async () => {
      const through = new Map<string, number>();
      for (const notice of notices.data ?? [])
        through.set(notice.requestId, Math.max(through.get(notice.requestId) ?? 0, notice.id));
      await Promise.all(
        [...through].map(([id, value]) =>
          call(requests + '/' + id + '/read', 'POST', { through: value }),
        ),
      );
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['notifications'] });
      await qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });
  const [notifications, showNotifications] = useState(false),
    [sideWidth, setSideWidth] = useState(250);
  const drag = useRef<number | null>(null),
    callbackKey = useRef<string | null>(null);
  const callback = useMutation({
    mutationFn: () =>
      call<{ id: string }>(requests, 'POST', {
        id: (callbackKey.current ??= crypto.randomUUID()),
        draft: emptyDraft,
        callback: true,
      }),
    onSuccess: (r) => {
      callbackKey.current = null;
      nav('/requests/' + r.id);
      void qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });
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
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') showNotifications(false);
    };
    window.addEventListener('portal-session-ended', ended);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('portal-session-ended', ended);
      window.removeEventListener('keydown', escape);
    };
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
  const p = profile.data,
    items = list.data ?? [],
    unread = notices.data?.length ?? 0;
  const kv = (key: string, value: string) => (
    <Fragment key={key}>
      <div className="k">{key}</div>
      <div className="v">{value || '—'}</div>
    </Fragment>
  );
  return (
    <div className="app">
      <div className="tb">
        <div className="title">Сервис-деск ККТ</div>
        <div className="sp" />
        <button
          className="ib"
          title="Обновить"
          aria-label="Обновить"
          onClick={() => qc.invalidateQueries()}
        >
          ⟳
        </button>
        <button
          className="ib bell"
          title="Уведомления"
          aria-label="Уведомления"
          onClick={() => showNotifications(true)}
        >
          ◔{unread > 0 && <span className="pill dot">{unread}</span>}
        </button>
      </div>
      <div className="mb">
        <div className="who">{p.organization}</div>
        <nav className="roles" aria-label="Личный кабинет">
          <button
            aria-current={location.pathname === '/' ? 'page' : undefined}
            aria-selected={location.pathname === '/'}
            onClick={() => nav('/')}
          >
            Клиент
          </button>
          <button
            aria-selected={location.pathname === '/requests'}
            onClick={() => nav('/requests')}
          >
            Мои заявки
          </button>
          <button aria-selected={location.pathname === '/profile'} onClick={() => nav('/profile')}>
            Профиль
          </button>
        </nav>
        <span className="sp" />
        {unread > 0 && <span className="pill">Новых: {unread}</span>}
        <button className="btn btn-sm" disabled={logout.isPending} onClick={() => logout.mutate()}>
          Выйти
        </button>
      </div>
      <div className="body">
        <aside className="side" style={{ flexBasis: sideWidth }}>
          <section className="grp" style={{ flex: '1 1 55%' }}>
            <div className="gh">Моя техника ({p.equipment.length})</div>
            <div className="gb">
              <div className="kv">{p.equipment.map((k) => kv(k.model, k.serial))}</div>
            </div>
          </section>
          <section className="grp" style={{ flex: '1 1 45%' }}>
            <div className="gh">Организация</div>
            <div className="gb">
              <div className="kv">
                {kv('ИНН', p.inn)}
                {kv('Адрес', p.address)}
                {kv('Контакт', p.contact)}
                {kv('Телефон', p.phone)}
              </div>
            </div>
          </section>
          <div className="row side-actions">
            <Link className="btn btn-p" to="/new">
              + Заявка
            </Link>
            <button className="btn" disabled={callback.isPending} onClick={() => callback.mutate()}>
              Связаться
            </button>
          </div>
          {(callback.error || logout.error) && (
            <p role="alert">{callback.error?.message || logout.error?.message}</p>
          )}
        </aside>
        <div
          className="vs"
          role="separator"
          aria-label="Ширина боковой панели"
          aria-orientation="vertical"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              setSideWidth((w) =>
                Math.max(165, Math.min(430, w + (e.key === 'ArrowRight' ? 10 : -10))),
              );
            }
          }}
          onPointerDown={(e) => {
            drag.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current !== null) {
              const delta = e.clientX - drag.current;
              setSideWidth((w) => Math.max(165, Math.min(430, w + delta)));
              drag.current = e.clientX;
            }
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
        <main className="main">
          <div className="rh">Сервис-деск клиента</div>
          <div className="rb">
            <Routes>
              <Route index element={<Overview home />} />
              <Route path="requests" element={<Overview />} />
              <Route
                path="new"
                element={
                  <>
                    <Overview home />
                    <Dialog title="Новая заявка">
                      <Editor profile={p} />
                    </Dialog>
                  </>
                }
              />
              <Route
                path="requests/:id"
                element={
                  <>
                    <Overview home />
                    <Dialog title="Заявка">
                      <Detail />
                    </Dialog>
                  </>
                }
              />
              <Route
                path="requests/:id/edit"
                element={
                  <>
                    <Overview home />
                    <Dialog title="Редактирование черновика">
                      <Detail />
                    </Dialog>
                  </>
                }
              />
              <Route path="notifications" element={<Notifications />} />
              <Route path="profile" element={<Account profile={p} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
      <footer className="status">
        <span>{list.isFetching ? 'Обновление…' : 'Готово'}</span>
        <span>
          Заявок: {items.length} · новых: {items.filter((r) => r.status === 'registered').length} ·
          просрочено:{' '}
          {
            items.filter(
              (r) => r.deadline && !closed(r.status) && new Date(r.deadline) < new Date(),
            ).length
          }
        </span>
      </footer>
      {notifications && (
        <div className="drw on">
          <div className="drbg" onClick={() => showNotifications(false)} />
          <aside className="dp" aria-label="Уведомления">
            <div className="dh">
              <span>Уведомления</span>
              <button
                className="btn btn-sm"
                disabled={readAll.isPending}
                onClick={() => readAll.mutate()}
              >
                Все прочитано
              </button>
              <button
                className="ib"
                aria-label="Закрыть уведомления"
                onClick={() => showNotifications(false)}
              >
                ✕
              </button>
            </div>
            <div
              className="db"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('a')) showNotifications(false);
              }}
            >
              {readAll.error && <p role="alert">{readAll.error.message}</p>}
              <Notifications drawer />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
export function Portal() {
  useEffect(() => {
    document.title = 'Сервис-деск ККТ — Дивизион';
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
