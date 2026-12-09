import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorMessage, LoadingMessage } from '../../components/AsyncStatus';
import { DataTable, type Column, type SortState } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { useRepository } from '../../data/RepositoryContext';
import type { Site } from '../../domain/types';
import { formatDate, formatKw } from '../../lib/format';
import { useAsync } from '../../lib/useAsync';
import { sortSitesByName } from './sorting';

type SiteColumnKey = 'name' | 'city' | 'capacity' | 'status' | 'commissioned';

const COLUMNS: readonly Column<Site, SiteColumnKey>[] = [
  {
    key: 'name',
    header: 'Name',
    sortable: true,
    render: (site) => (
      <Link to={`/sites/${site.id}`} onClick={(e) => e.stopPropagation()}>
        {site.name}
      </Link>
    ),
  },
  { key: 'city', header: 'City', render: (site) => `${site.city}, ${site.country}` },
  {
    key: 'capacity',
    header: 'Capacity',
    align: 'end',
    render: (site) => formatKw(site.capacityKw),
  },
  { key: 'status', header: 'Status', render: (site) => <StatusBadge value={site.status} /> },
  {
    key: 'commissioned',
    header: 'Commissioned',
    render: (site) => <time dateTime={site.commissionedOn}>{formatDate(site.commissionedOn)}</time>,
  },
];

export function SitesPage() {
  const repository = useRepository();
  const navigate = useNavigate();
  const [sort, setSort] = useState<SortState<SiteColumnKey>>({ key: 'name', direction: 'asc' });

  const load = useCallback(() => repository.listSites(), [repository]);
  const state = useAsync(load);

  const rows = useMemo(
    () => (state.status === 'success' ? sortSitesByName(state.data, sort.direction) : []),
    [state, sort.direction],
  );

  const handleSortChange = (key: SiteColumnKey) => {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    );
  };

  if (state.status === 'loading') return <LoadingMessage />;
  if (state.status === 'error') return <ErrorMessage error={state.error} />;

  return (
    <>
      <h1>Sites</h1>
      <DataTable
        caption={`${rows.length} solar sites`}
        columns={COLUMNS}
        rows={rows}
        getRowKey={(site) => site.id}
        onRowClick={(site) => void navigate(`/sites/${site.id}`)}
        sort={sort}
        onSortChange={handleSortChange}
        emptyMessage="No sites yet."
      />
    </>
  );
}
