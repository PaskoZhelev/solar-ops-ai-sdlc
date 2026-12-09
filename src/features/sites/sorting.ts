import type { SortDirection } from '../../components/DataTable';
import type { Site } from '../../domain/types';

export function sortSitesByName(sites: readonly Site[], direction: SortDirection = 'asc'): Site[] {
  const sorted = [...sites].sort((a, b) => {
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });
  return direction === 'asc' ? sorted : sorted.reverse();
}
