import React, { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';

interface SnapshotCalendarProps {
  value: string;
  onChange: (date: string) => void;
}

export const SnapshotCalendar: React.FC<SnapshotCalendarProps> = ({ value, onChange }) => {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [pickerMonth, setPickerMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const monthDate = new Date(`${pickerMonth}-01T00:00:00Z`);
  const daysInMonth = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0)).getUTCDate();
  const firstDayOffset = (monthDate.getUTCDay() + 6) % 7;
  const days = Array.from({ length: firstDayOffset + daysInMonth }, (_, index) => index < firstDayOffset ? null : index - firstDayOffset + 1);
  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const years = Array.from({ length: 31 }, (_, index) => new Date().getFullYear() - 15 + index);
  const months = Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', { month: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(2020, index, 1)))
  );

  const moveMonth = (offset: number) => {
    const next = new Date(Date.UTC(year, month + offset, 1));
    setPickerMonth(next.toISOString().slice(0, 7));
  };

  const chooseDay = (day: number) => {
    onChange(`${pickerMonth}-${String(day).padStart(2, '0')}`);
    setIsOpen(false);
  };

  return (
    <div className="relative flex items-center gap-2">
      <button
        type="button"
        title={language === 'vi' ? 'Chọn ngày xem snapshot' : 'Choose snapshot date'}
        aria-label={language === 'vi' ? 'Chọn ngày xem snapshot' : 'Choose snapshot date'}
        onClick={() => setIsOpen(current => !current)}
        className={`relative shrink-0 cursor-pointer rounded-lg border p-1.5 transition ${value ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
      >
        <CalendarDays className="h-4 w-4" />
      </button>
      {isOpen && (
        <div className="absolute left-0 top-10 z-20 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => moveMonth(-1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title={language === 'vi' ? 'Tháng trước' : 'Previous month'}><ChevronLeft className="h-4 w-4" /></button>
            <div className="flex items-center gap-1">
              <select aria-label={language === 'vi' ? 'Chọn tháng' : 'Select month'} value={month} onChange={event => setPickerMonth(`${year}-${String(Number(event.target.value) + 1).padStart(2, '0')}`)} className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold text-slate-700">
                {months.map((label, index) => <option key={label} value={index}>{label}</option>)}
              </select>
              <select aria-label={language === 'vi' ? 'Chọn năm' : 'Select year'} value={year} onChange={event => setPickerMonth(`${event.target.value}-${String(month + 1).padStart(2, '0')}`)} className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold text-slate-700">
                {years.map(item => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => moveMonth(1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title={language === 'vi' ? 'Tháng sau' : 'Next month'}><ChevronRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => setIsOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100" title={language === 'vi' ? 'Đóng' : 'Close'}><X className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-400">
            {(language === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']).map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day, index) => day === null ? <span key={`empty-${index}`} /> : (
              <button key={day} type="button" onClick={() => chooseDay(day)} className={`rounded py-1.5 text-[11px] ${value === `${pickerMonth}-${String(day).padStart(2, '0')}` ? 'bg-blue-600 font-bold text-white' : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'}`}>
                {day}
              </button>
            ))}
          </div>
        </div>
      )}
      {value && <button type="button" onClick={() => onChange('')} className="text-[10px] font-semibold text-blue-600 hover:text-blue-800">{language === 'vi' ? 'Hiện tại' : 'Current'}</button>}
    </div>
  );
};
