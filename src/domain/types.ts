export type SiteStatus = 'operational' | 'degraded' | 'offline' | 'maintenance';

export interface Site {
  id: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  capacityKw: number;
  status: SiteStatus;
  commissionedOn: string; // ISO date 'YYYY-MM-DD'
  inverters: Inverter[];
}

export interface Inverter {
  id: string;
  model: string;
  ratedKw: number;
  panelCount: number;
  status: 'ok' | 'warning' | 'fault';
}

export interface ProductionReading {
  siteId: string;
  date: string;
  kwh: number;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';
export interface Alert {
  id: string;
  siteId: string;
  severity: AlertSeverity;
  message: string;
  createdAt: string;
  acknowledged: boolean;
}

// Defined now, used by backlog features later (no UI yet).
export interface MaintenanceTask {
  id: string;
  siteId: string;
  title: string;
  dueOn: string;
  assignee?: string;
  status: 'open' | 'in_progress' | 'done';
}
