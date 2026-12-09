import { countActiveAlerts, energyBetween, totalCapacityKw } from '../../domain/calculations';
import type { Alert, ProductionReading, Site } from '../../domain/types';

export interface DashboardKpis {
  totalSites: number;
  totalCapacityKw: number;
  energyKwh: number;
  activeAlerts: number;
}

export function selectDashboardKpis(
  sites: readonly Site[],
  readings: readonly ProductionReading[],
  alerts: readonly Alert[],
  range: { from: string; to: string },
): DashboardKpis {
  return {
    totalSites: sites.length,
    totalCapacityKw: totalCapacityKw(sites),
    energyKwh: energyBetween(readings, range.from, range.to),
    activeAlerts: countActiveAlerts(alerts),
  };
}

/** Most recent alerts first (by `createdAt`), limited to `limit`. */
export function selectRecentAlerts(alerts: readonly Alert[], limit = 5): Alert[] {
  return [...alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}
