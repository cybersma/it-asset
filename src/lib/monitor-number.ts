import type { Monitor } from '../types';

export function getNextMonitorNumber(
  companyCode: string | undefined,
  monitors: Pick<Monitor, 'monitorNumber'>[]
): string {
  const prefix = companyCode?.trim().toUpperCase() || '';
  if (!/^[A-Z0-9]{2,20}$/.test(prefix)) return '';

  const pattern = new RegExp(`^${prefix}_MNT\\.(\\d+)$`);
  const lastNumber = monitors.reduce((max, monitor) => {
    const match = monitor.monitorNumber.match(pattern);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return `${prefix}_MNT.${String(lastNumber + 1).padStart(3, '0')}`;
}
