import { NavLink, Outlet } from 'react-router';

export function Layout() {
  return (
    <div className="app-layout">
      <div className="topbar">
        <div className="topbar-title">Наряды ККТ</div>
        <div className="topbar-spacer" />
        <div className="topbar-user">Анна Смирнова</div>
      </div>
      <nav className="nav">
        <NavLink to="/naryads" className={({ isActive }) => isActive ? 'active' : ''}>Наряды</NavLink>
        <NavLink to="/executors" className={({ isActive }) => isActive ? 'active' : ''}>Исполнители</NavLink>
        <NavLink to="/work-types" className={({ isActive }) => isActive ? 'active' : ''}>Виды работ</NavLink>
        <NavLink to="/templates" className={({ isActive }) => isActive ? 'active' : ''}>Шаблоны</NavLink>
      </nav>
      <div className="page">
        <Outlet />
      </div>
    </div>
  );
}
