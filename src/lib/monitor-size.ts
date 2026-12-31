const INCH_SIZE_PATTERN = /^(\d+(?:[.,]\d+)?)\s*(?:"|″|”|inches?\b)(.*)$/i;

export const normalizeMonitorSize = (value?: string | null): string => {
  const size = value?.trim() ?? '';
  const match = size.match(INCH_SIZE_PATTERN);
  if (!match) return size;

  const [, measurement, suffix] = match;
  return `${measurement} inch${suffix.trim() ? ` ${suffix.trim()}` : ''}`;
};
