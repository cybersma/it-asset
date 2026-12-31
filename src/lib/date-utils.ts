const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function toDateInputValue(value?: string | Date | null): string {
  if (!value) return '';
  const text = String(value);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function toDateTimeLocalValue(value?: string | Date | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: VIETNAM_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date).reduce<Record<string, string>>((result, part) => {
    result[part.type] = part.value;
    return result;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function getOnboardingScheduledAt(startDate: string | Date): Date {
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) return start;

  const parts = getVietnamDateParts(start);
  const scheduledDay = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12));
  let workdaysToSubtract = 2;
  while (workdaysToSubtract > 0) {
    scheduledDay.setUTCDate(scheduledDay.getUTCDate() - 1);
    const weekday = scheduledDay.getUTCDay();
    if (weekday !== 0 && weekday !== 6) workdaysToSubtract -= 1;
  }

  return new Date(Date.UTC(
    scheduledDay.getUTCFullYear(),
    scheduledDay.getUTCMonth(),
    scheduledDay.getUTCDate(),
    1
  ));
}

export function formatDateVN(value?: string | Date | null): string {
  if (!value) return '--';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-');
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text;
  const parts = getVietnamDateParts(date);
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatDateForLocale(value: string | Date | null | undefined, locale: 'vi-VN' | 'en-US'): string {
  if (!value || locale === 'vi-VN') return formatDateVN(value);
  const text = String(value);
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T12:00:00+07:00` : value);
  if (Number.isNaN(date.getTime())) return text;
  return new Intl.DateTimeFormat(locale, {
    timeZone: VIETNAM_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

export function formatDateTimeVN(value?: string | Date | null): string {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const parts = getVietnamDateParts(date);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatDateTimeForLocale(value: string | Date | null | undefined, locale: 'vi-VN' | 'en-US'): string {
  if (!value || locale === 'vi-VN') return formatDateTimeVN(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    timeZone: VIETNAM_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
}

export function getVietnamDateKey(date: Date = new Date()): string {
  const parts = getVietnamDateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isDateWithinRange(
  value: string | Date | null | undefined,
  fromDate: string,
  toDate: string
): boolean {
  if (!fromDate && !toDate) return true;
  if (!value) return false;

  const text = String(value);
  let dateValue: string;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    dateValue = text;
  } else {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    const parts = getVietnamDateParts(date);
    dateValue = `${parts.year}-${parts.month}-${parts.day}`;
  }

  return (!fromDate || dateValue >= fromDate) && (!toDate || dateValue <= toDate);
}

function getVietnamDateParts(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VIETNAM_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date).reduce<Record<string, string>>((result, part) => {
    result[part.type] = part.value;
    return result;
  }, {});
}

export function parseImportDate(value?: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }

  const text = String(value).trim();
  if (!text) return null;
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) return buildDateValue(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));

  const parts = text.split(/[\/.-]/).map(part => Number(part));
  if (parts.length >= 3 && parts.every(Number.isFinite)) {
    let year: number;
    let month: number;
    let day: number;
    if (parts[0] < 100) {
      year = parts[0] >= 70 ? 1900 + parts[0] : 2000 + parts[0];
      month = parts[1];
      day = parts[2];
    } else if (parts[0] > 12) {
      day = parts[0];
      month = parts[1];
      year = parts[2];
    } else if (parts[1] > 12) {
      month = parts[0];
      day = parts[1];
      year = parts[2];
    } else {
      month = parts[0];
      day = parts[1];
      year = parts[2];
    }
    return buildDateValue(year, month, day);
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function buildDateValue(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}
