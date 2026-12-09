import type { AlertSeverity, Inverter, SiteStatus } from '../domain/types';
import styles from './StatusBadge.module.css';

export type BadgeValue = SiteStatus | AlertSeverity | Inverter['status'];

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONES: Record<BadgeValue, Tone> = {
  operational: 'success',
  ok: 'success',
  degraded: 'warning',
  warning: 'warning',
  offline: 'danger',
  fault: 'danger',
  critical: 'danger',
  maintenance: 'info',
  info: 'neutral',
};

interface StatusBadgeProps {
  value: BadgeValue;
}

export function StatusBadge({ value }: StatusBadgeProps) {
  return <span className={`${styles.badge} ${styles[TONES[value]]}`}>{value}</span>;
}
