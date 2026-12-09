import { Route, Routes } from 'react-router';
import { ComingSoon } from '../components/ComingSoon';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SiteDetailPage } from '../features/sites/SiteDetailPage';
import { SitesPage } from '../features/sites/SitesPage';
import { Layout } from './Layout';
import { NotFoundPage } from './NotFoundPage';

/** All app routes. When adding a page, also add it to `NAV_ITEMS` in navigation.ts. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="sites" element={<SitesPage />} />
        <Route path="sites/:id" element={<SiteDetailPage />} />
        <Route path="alerts" element={<ComingSoon title="Alerts" />} />
        <Route path="maintenance" element={<ComingSoon title="Maintenance" />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
