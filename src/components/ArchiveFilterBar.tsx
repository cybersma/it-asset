import React from 'react';
import { Search } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';

export type ArchiveDateRange = {
  from: string;
  to: string;
  period: 'ALL' | 'LAST_30_DAYS' | 'LAST_3_MONTHS' | 'THIS_YEAR' | 'CUSTOM';
};

interface Props {
  search: string;
  searchPlaceholder: string;
  onSearchChange: (value: string) => void;
  dateRange: ArchiveDateRange;
  onDateRangeChange: (dateRange: ArchiveDateRange) => void;
  children?: React.ReactNode;
}

const getVietnamToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());

const addDays = (dateValue: string, days: number) => {
  const date = new Date(`${dateValue}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const subtractMonths = (dateValue: string, months: number) => {
  const [year, month, day] = dateValue.split('-').map(Number);
  const targetMonth = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDayOfMonth = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
  targetMonth.setUTCDate(Math.min(day, lastDayOfMonth));
  return targetMonth.toISOString().slice(0, 10);
};

export const ArchiveFilterBar: React.FC<Props> = ({
  search,
  searchPlaceholder,
  onSearchChange,
  dateRange,
  onDateRangeChange,
  children
}) => {
  const { t } = useLanguage();

  const changePeriod = (period: ArchiveDateRange['period']) => {
    if (period === 'CUSTOM') {
      onDateRangeChange({ ...dateRange, period });
      return;
    }

    if (period === 'ALL') {
      onDateRangeChange({ from: '', to: '', period });
      return;
    }

    const today = getVietnamToday();
    if (period === 'LAST_30_DAYS') {
      onDateRangeChange({ from: addDays(today, -29), to: today, period });
      return;
    }
    if (period === 'LAST_3_MONTHS') {
      onDateRangeChange({ from: subtractMonths(today, 3), to: today, period });
      return;
    }

    onDateRangeChange({ from: `${today.slice(0, 4)}-01-01`, to: today, period });
  };

  const changeDate = (key: 'from' | 'to', value: string) => {
    onDateRangeChange({ ...dateRange, [key]: value, period: 'CUSTOM' });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_minmax(300px,auto)_minmax(180px,auto)] gap-3 items-center">
        <div className="relative min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={event => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0">
            <span className="sr-only">{t('archive.fromDate')}</span>
            <input
              type="date"
              aria-label={t('archive.fromDate')}
              value={dateRange.from}
              max={dateRange.to || undefined}
              onChange={event => changeDate('from', event.target.value)}
              className="w-full min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </label>
          <label className="min-w-0">
            <span className="sr-only">{t('archive.toDate')}</span>
            <input
              type="date"
              aria-label={t('archive.toDate')}
              value={dateRange.to}
              min={dateRange.from || undefined}
              onChange={event => changeDate('to', event.target.value)}
              className="w-full min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </label>
        </div>

        <div className="flex gap-2 min-w-0">
          <select
            value={dateRange.period}
            onChange={event => {
              const period = event.target.value;
              if (period === 'ALL' || period === 'LAST_30_DAYS' || period === 'LAST_3_MONTHS' || period === 'THIS_YEAR' || period === 'CUSTOM') {
                changePeriod(period);
              }
            }}
            aria-label={t('archive.dateRange')}
            className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="ALL">{t('archive.allTime')}</option>
            <option value="LAST_30_DAYS">{t('archive.last30Days')}</option>
            <option value="LAST_3_MONTHS">{t('archive.last3Months')}</option>
            <option value="THIS_YEAR">{t('archive.thisYear')}</option>
            <option value="CUSTOM">{t('archive.customRange')}</option>
          </select>
          {children}
        </div>
      </div>
    </div>
  );
};
