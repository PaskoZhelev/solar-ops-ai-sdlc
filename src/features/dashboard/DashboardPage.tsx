import { useCallback } from 'react';
import { Link } from 'react-router';
import { ErrorMessage, LoadingMessage } from '../../components/AsyncStatus';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useRepository } from '../../data/RepositoryContext';
import { lastNDays, toIsoDate } from '../../lib/dates';
import { formatDateTime, formatKw, formatKwh, formatNumber } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { selectDashboardKpis, selectRecentAlerts } from './selectors';
import styles from './DashboardPage.module.css';

const ENERGY_WINDOW_DAYS = 7;

export function DashboardPage() {
  const repository = useRepository();

  const load = useCallback(async () => {
    const range = lastNDays(toIsoDate(new Date()), ENERGY_WINDOW_DAYS);
    const [sites, alerts] = await Promise.all([repository.listSites(), repository.listAlerts()]);
    const readings = (
      await Promise.all(sites.map((s) => repository.listReadings(s.id, range.from, range.to)))
    ).flat();
    return {
      sites,
      kpis: selectDashboardKpis(sites, readings, alerts, range),
      recentAlerts: selectRecentAlerts(alerts),
    };
  }, [repository]);

  const state = useAsync(load);

  if (state.status === 'loading') return <LoadingMessage />;
  if (state.status === 'error') return <ErrorMessage error={state.error} />;

  const { sites, kpis, recentAlerts } = state.data;
  const siteNames = new Map(sites.map((s) => [s.id, s.name]));

  return (
    <>
      <h1>Dashboard</h1>
      <section aria-label="Key metrics" className={styles.kpis}>
        <KpiCard label="Total sites" value={formatNumber(kpis.totalSites)} />
        <KpiCard label="Total capacity" value={formatKw(kpis.totalCapacityKw)} />
        <KpiCard
          label="Energy last 7 days"
          value={formatKwh(kpis.energyKwh)}
          hint="Across all sites"
        />
        <KpiCard
          label="Active alerts"
          value={formatNumber(kpis.activeAlerts)}
          hint="Unacknowledged"
        />
      </section>

      <section aria-labelledby="recent-alerts-heading">
        <h2 id="recent-alerts-heading">Recent alerts</h2>
        {recentAlerts.length === 0 ? (
          <p>No alerts.</p>
        ) : (
          <ul className={styles.alerts}>
            {recentAlerts.map((alert) => (
              <li key={alert.id} className={styles.alert}>
                <StatusBadge value={alert.severity} />
                <span className={styles.alertMessage}>{alert.message}</span>
                <Link to={`/sites/${alert.siteId}`}>
                  {siteNames.get(alert.siteId) ?? alert.siteId}
                </Link>
                <time dateTime={alert.createdAt} className={styles.alertTime}>
                  {formatDateTime(alert.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
