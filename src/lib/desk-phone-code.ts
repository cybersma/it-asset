import type { DeskPhone } from '../types';

export function getNextDeskPhoneCode(
  companyCode: string | undefined,
  deskPhones: Pick<DeskPhone, 'deviceCode'>[]
): string {
  const prefix = companyCode?.trim().toUpperCase() || '';
  if (!/^[A-Z0-9]{2,20}$/.test(prefix)) return '';

  const pattern = new RegExp(`^${prefix}-DP\\.(\\d+)$`);
  const lastNumber = deskPhones.reduce((max, deskPhone) => {
    const match = deskPhone.deviceCode.match(pattern);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return `${prefix}-DP.${lastNumber + 1}`;
}
