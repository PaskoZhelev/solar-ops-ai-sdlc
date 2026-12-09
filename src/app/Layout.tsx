import { NavLink, Outlet } from 'react-router';
import { NAV_ITEMS } from './navigation';
import styles from './Layout.module.css';

export function Layout() {
  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <span className={styles.brand}>☀️ Solar Ops</span>
        <span className={styles.version}>v{__APP_VERSION__}</span>
      </header>
      <nav aria-label="Main" className={styles.nav}>
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => (isActive ? styles.active : undefined)}
              >
                {item.label}
                {item.soon && <span className={styles.soon}>soon</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
