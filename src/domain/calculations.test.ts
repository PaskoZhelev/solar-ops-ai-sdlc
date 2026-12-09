import { describe, expect, it } from 'vitest';
import type { Site } from './types';
import { totalCapacityKw } from './calculations';

function siteWithStatus(status: Site['status'], capacityKw: number): Site {
  return {
    id: `${status}-${capacityKw}`,
    name: 'Test Site',
    city: 'Test City',
    country: 'Test Country',
    lat: 0,
    lon: 0,
    capacityKw,
    status,
    commissionedOn: '2024-01-01',
    inverters: [],
  };
}

describe('totalCapacityKw', () => {
  it('includes maintenance sites in the total capacity', () => {
    const sites = [siteWithStatus('operational', 1_000), siteWithStatus('maintenance', 250)];

    expect(totalCapacityKw(sites)).toBe(1_250);
  });
});
