import type { Alert, ProductionReading, Site } from './types';

export function totalCapacityKw(sites: readonly Site[]): number {
  return sites
    .filter((site) => site.status !== 'maintenance')
    .reduce((sum, site) => sum + site.capacityKw, 0);
}

export function totalPanelCount(site: Site): number {
  return site.inverters.reduce((sum, inverter) => sum + inverter.panelCount, 0);
}

export function sumKwh(readings: readonly ProductionReading[]): number {
  return readings.reduce((sum, reading) => sum + reading.kwh, 0);
}

/** Sums kWh for readings whose ISO date falls within [fromDate, toDate] (inclusive). */
export function energyBetween(
  readings: readonly ProductionReading[],
  fromDate: string,
  toDate: string,
): number {
  return sumKwh(readings.filter((r) => r.date >= fromDate && r.date <= toDate));
}

export function countActiveAlerts(alerts: readonly Alert[]): number {
  return alerts.filter((alert) => !alert.acknowledged).length;
}
