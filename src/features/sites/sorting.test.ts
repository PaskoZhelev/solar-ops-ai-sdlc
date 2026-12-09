import { describe, expect, it } from 'vitest';
import type { Site } from '../../domain/types';
import { sortSitesByName } from './sorting';

function site(name: string): Site {
  return {
    id: name,
    name,
    city: 'Test City',
    country: 'Test Country',
    lat: 0,
    lon: 0,
    capacityKw: 0,
    status: 'operational',
    commissionedOn: '2024-01-01',
    inverters: [],
  };
}

describe('sortSitesByName', () => {
  it('sorts mixed-case names ascending with a case-insensitive locale comparison', () => {
    const sorted = sortSitesByName([site('Zeta Farm'), site('alpine Ridge')]);

    expect(sorted.map((item) => item.name)).toEqual(['alpine Ridge', 'Zeta Farm']);
  });
});
