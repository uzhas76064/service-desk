import { NavLink, Outlet } from 'react-router';
import { useAuth } from './auth.js';

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="app-layout">
      <div className="topbar">
        <div className="topbar-title">Наряды ККТ</div>
        <div className="topbar-spacer" />
        <div className="topbar-user">
          {user?.full_name}
          <button className="btn btn-sm" style={{ marginLeft: 8 }} onClick={logout}>Выход</button>
        </div>
      </div>
      <nav className="nav">
        <NavLink to="/naryads" className={({ isActive }) => isActive ? 'active' : ''}>Наряды</NavLink>
        <NavLink to="/executors" className={({ isActive }) => isActive ? 'active' : ''}>Исполнители</NavLink>
        <NavLink to="/organizations" className={({ isActive }) => isActive ? 'active' : ''}>Организации</NavLink>
        <NavLink to="/work-types" className={({ isActive }) => isActive ? 'active' : ''}>Виды работ</NavLink>
        <NavLink to="/templates" className={({ isActive }) => isActive ? 'active' : ''}>Шаблоны</NavLink>
        <NavLink to="/import" className={({ isActive }) => isActive ? 'active' : ''}>Импорт</NavLink>
      </nav>
      <div className="page">
        <Outlet />
      </div>
    </div>
  );
}
