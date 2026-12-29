import { NavLink, Outlet, useLocation } from 'react-router';
import { Suspense } from 'react';
import { useAuth } from './auth.js';
import { PwaControls } from './components/PwaControls.js';
import { OrderNotifications } from './components/OrderNotifications.js';
import { RouteErrorBoundary } from './components/RouteErrorBoundary.js';

export function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="app-layout">
      <div className="topbar">
        <div className="topbar-title">Наряды ККТ</div>
        <div className="topbar-spacer" />
        <div className="topbar-user">
          <span>{user?.full_name}</span>
          {user?.executor_id != null && <OrderNotifications key={user.id} userId={user.id} />}
          <PwaControls />
          <button className="btn btn-sm" onClick={logout}>Выход</button>
        </div>
      </div>
      <nav className="nav">
        <NavLink to="/naryads" className={({ isActive }) => isActive ? 'active' : ''}>Наряды</NavLink>
        {user?.executor_id != null && <NavLink to="/my-naryads">Мои наряды</NavLink>}
        <NavLink to="/archive">Архив</NavLink>
        <NavLink to="/executors" className={({ isActive }) => isActive ? 'active' : ''}>Исполнители</NavLink>
        <NavLink to="/organizations" className={({ isActive }) => isActive ? 'active' : ''}>Организации</NavLink>
        <NavLink to="/kkts" className={({ isActive }) => isActive ? 'active' : ''}>ККТ</NavLink>
        <NavLink to="/work-types" className={({ isActive }) => isActive ? 'active' : ''}>Виды работ</NavLink>
        <NavLink to="/templates" className={({ isActive }) => isActive ? 'active' : ''}>Шаблоны</NavLink>
        {user?.executor_id == null && <NavLink to="/import" className={({ isActive }) => isActive ? 'active' : ''}>Импорт</NavLink>}
      </nav>
      <div className="page">
        <RouteErrorBoundary key={pathname}>
          <Suspense fallback={<div className="loading">Загрузка...</div>}>
            <Outlet />
          </Suspense>
        </RouteErrorBoundary>
      </div>
    </div>
  );
}
