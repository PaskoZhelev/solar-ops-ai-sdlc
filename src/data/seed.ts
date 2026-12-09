import type { Alert, MaintenanceTask, ProductionReading, Site } from '../domain/types';
import { addDays } from '../lib/dates';
import alertsSeed from './seed/alerts.json';
import maintenanceSeed from './seed/maintenance-tasks.json';
import readingsSeed from './seed/readings.json';
import sitesSeed from './seed/sites.json';

/** Everything the app persists. Stored as one JSON document. */
export interface SolarData {
  sites: Site[];
  alerts: Alert[];
  readings: ProductionReading[];
  maintenanceTasks: MaintenanceTask[];
}

interface SeedReading {
  siteId: string;
  daysAgo: number;
  kwh: number;
}

/**
 * Builds fresh demo data. Readings are stored as day offsets in the seed so the
 * demo always has recent production relative to `today` (ISO 'YYYY-MM-DD').
 */
export function createSeedData(today: string): SolarData {
  return structuredClone({
    sites: sitesSeed as Site[],
    alerts: alertsSeed as Alert[],
    readings: (readingsSeed as SeedReading[]).map(({ siteId, daysAgo, kwh }) => ({
      siteId,
      date: addDays(today, -daysAgo),
      kwh,
    })),
    maintenanceTasks: maintenanceSeed as MaintenanceTask[],
  });
}
