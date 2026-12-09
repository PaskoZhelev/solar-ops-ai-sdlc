import type { Alert, ProductionReading, Site } from '../domain/types';
import { toIsoDate } from '../lib/dates';
import { createSeedData, type SolarData } from './seed';

/**
 * Data access boundary. Promise-based so an HTTP implementation can be dropped in later.
 * To add a capability: extend this interface, implement it in `DocumentRepository`, add a test.
 */
export interface SolarRepository {
  listSites(): Promise<Site[]>;
  getSite(id: string): Promise<Site | undefined>;
  listAlerts(): Promise<Alert[]>;
  listReadings(siteId: string, fromDate: string, toDate: string): Promise<ProductionReading[]>;
  resetToSeed(): Promise<void>;
}

export const STORAGE_KEY = 'solar-ops:v1';

/** Minimal storage contract (matches `window.localStorage`). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Clock = () => Date;

/** Shared implementation over a single in-memory `SolarData` document. */
abstract class DocumentRepository implements SolarRepository {
  protected constructor(private readonly clock: Clock) {}

  protected abstract read(): SolarData;
  protected abstract write(data: SolarData): void;

  protected seed(): SolarData {
    return createSeedData(toIsoDate(this.clock()));
  }

  listSites(): Promise<Site[]> {
    return Promise.resolve(structuredClone(this.read().sites));
  }

  getSite(id: string): Promise<Site | undefined> {
    const site = this.read().sites.find((s) => s.id === id);
    return Promise.resolve(site ? structuredClone(site) : undefined);
  }

  listAlerts(): Promise<Alert[]> {
    return Promise.resolve(structuredClone(this.read().alerts));
  }

  listReadings(siteId: string, fromDate: string, toDate: string): Promise<ProductionReading[]> {
    const readings = this.read().readings.filter(
      (r) => r.siteId === siteId && r.date >= fromDate && r.date <= toDate,
    );
    return Promise.resolve(structuredClone(readings));
  }

  resetToSeed(): Promise<void> {
    this.write(this.seed());
    return Promise.resolve();
  }
}

export class LocalStorageRepository extends DocumentRepository {
  constructor(
    private readonly storage: KeyValueStorage,
    clock: Clock = () => new Date(),
  ) {
    super(clock);
  }

  protected read(): SolarData {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as SolarData;
      } catch {
        // Corrupt payload: fall through and re-seed.
      }
    }
    const data = this.seed();
    this.write(data);
    return data;
  }

  protected write(data: SolarData): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
}

/** Non-persistent repository for tests and previews. */
export class InMemoryRepository extends DocumentRepository {
  private data: SolarData;

  constructor(data?: SolarData, clock: Clock = () => new Date()) {
    super(clock);
    this.data = data ?? this.seed();
  }

  protected read(): SolarData {
    return this.data;
  }

  protected write(data: SolarData): void {
    this.data = data;
  }
}
