import type { SortDirection } from '../../components/DataTable';
import type { Site } from '../../domain/types';

export function sortSitesByName(sites: readonly Site[], direction: SortDirection = 'asc'): Site[] {
  const sorted = [...sites].sort((a, b) => {
    const comparison = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    return direction === 'asc' ? comparison : -comparison;
  });
  return sorted;
}
