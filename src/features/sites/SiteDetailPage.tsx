import { useCallback } from 'react';
import { Link, useParams } from 'react-router';
import { ErrorMessage, LoadingMessage } from '../../components/AsyncStatus';
import { DataTable, type Column } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { useRepository } from '../../data/RepositoryContext';
import { totalPanelCount } from '../../domain/calculations';
import type { Inverter } from '../../domain/types';
import { formatDate, formatKw, formatNumber } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import styles from './SiteDetailPage.module.css';

const INVERTER_COLUMNS: readonly Column<Inverter>[] = [
  { key: 'id', header: 'ID', render: (inv) => inv.id },
  { key: 'model', header: 'Model', render: (inv) => inv.model },
  { key: 'rated', header: 'Rated', align: 'end', render: (inv) => formatKw(inv.ratedKw) },
  { key: 'panels', header: 'Panels', align: 'end', render: (inv) => formatNumber(inv.panelCount) },
  { key: 'status', header: 'Status', render: (inv) => <StatusBadge value={inv.status} /> },
];

export function SiteDetailPage() {
  const { id = '' } = useParams();
  const repository = useRepository();
  const load = useCallback(() => repository.getSite(id), [repository, id]);
  const state = useAsync(load);

  if (state.status === 'loading') return <LoadingMessage />;
  if (state.status === 'error') return <ErrorMessage error={state.error} />;

  const site = state.data;
  if (!site) {
    return (
      <section>
        <h1>Site not found</h1>
        <p>
          No site with id <code>{id}</code> exists. <Link to="/sites">Back to sites</Link>
        </p>
      </section>
    );
  }

  return (
    <>
      <p>
        <Link to="/sites">← All sites</Link>
      </p>
      <header className={styles.header}>
        <h1>{site.name}</h1>
        <StatusBadge value={site.status} />
      </header>
      <dl className={styles.facts}>
        <div>
          <dt>Location</dt>
          <dd>
            {site.city}, {site.country}
          </dd>
        </div>
        <div>
          <dt>Coordinates</dt>
          <dd>
            {site.lat.toFixed(4)}, {site.lon.toFixed(4)}
          </dd>
        </div>
        <div>
          <dt>Capacity</dt>
          <dd>{formatKw(site.capacityKw)}</dd>
        </div>
        <div>
          <dt>Commissioned</dt>
          <dd>
            <time dateTime={site.commissionedOn}>{formatDate(site.commissionedOn)}</time>
          </dd>
        </div>
        <div>
          <dt>Total panels</dt>
          <dd>{formatNumber(totalPanelCount(site))}</dd>
        </div>
      </dl>

      <h2>Inverters</h2>
      <DataTable
        caption={`${site.inverters.length} inverters`}
        columns={INVERTER_COLUMNS}
        rows={site.inverters}
        getRowKey={(inv) => inv.id}
        emptyMessage="No inverters registered."
      />
    </>
  );
}
