export interface NavItem {
  to: string;
  label: string;
  /** Placeholder route for a backlog feature; shown with a "soon" tag. */
  soon?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard' },
  { to: '/sites', label: 'Sites' },
  { to: '/alerts', label: 'Alerts', soon: true },
  { to: '/maintenance', label: 'Maintenance', soon: true },
  { to: '/settings', label: 'Settings' },
];
