import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ticket, Plus, Search, Eye, Filter, X,
  User, Calendar, Clock, AlertTriangle, ListChecks, Bot, Wrench, ChevronDown, Sparkles,
  ArrowDown, ArrowDownUp, ArrowUp
} from 'lucide-react';
import { Ticket as TicketType, TicketDetail, TicketTask, TicketSummary, UserEmployee } from '../../../types';
import { formatDateTimeVN } from '../../../lib/date-utils';
import { matchesSearch } from '../../../lib/search-utils';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getTicketListTitle } from '../ticket-list-title';
import { getTicketStatusSortRank, sortTicketsByStatusAndDueDate } from '../ticket-sort';

interface Props {
  tickets: TicketType[];
  users: UserEmployee[];
  summary: TicketSummary | null;
  onRefresh: () => void | Promise<void>;
  onView: (id: string) => void;
  onCreate: () => void;
  onCreateAgent: () => void;
}

const statusStyles: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  APPROVED: 'bg-amber-50 text-amber-700 border-amber-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ARCHIVED: 'bg-slate-100 text-slate-500 border-slate-200'
};
const priorityStyles: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-600', MEDIUM: 'bg-blue-100 text-blue-700', HIGH: 'bg-orange-100 text-orange-700', URGENT: 'bg-red-100 text-red-700'
};
type QuickFilter = 'ALL' | 'ACTIVE' | 'COMPLETED_MONTH' | 'OVERDUE';
const ticketMonthFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'numeric',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh'
});

export const TicketsView: React.FC<Props> = ({ tickets, users, summary, onRefresh, onView, onCreate, onCreateAgent }) => {
  const { t: translate, language } = useLanguage();
  const refreshRef = useRef(onRefresh);
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortColumn, setSortColumn] = useState<'status' | 'dueDate'>('dueDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  refreshRef.current = onRefresh;

  useEffect(() => {
    let lastRefreshAt = 0;
    const refreshWhenVisible = (force = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (!force && now - lastRefreshAt < 15_000) return;
      lastRefreshAt = now;
      void refreshRef.current();
    };
    const handleVisibilityOrFocus = () => refreshWhenVisible(false);
    const intervalId = window.setInterval(() => refreshWhenVisible(true), 30_000);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    refreshWhenVisible(true);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  const currentMonth = ticketMonthFormatter.format(new Date());
  const filtered = useMemo(() => tickets.filter(t => {
    if (t.status === 'ARCHIVED') return false; // Đã lưu trữ không hiển thị ở trang Ticket
    const relatedEmployee = users.find(user => user.id === t.relatedUserId || user.employeeId === t.relatedUserId);
    const text = `${t.ticketCode} ${t.title} ${t.employeeId || ''} ${t.fullName || ''} ${t.username || ''} ${t.email || ''} ${t.department || relatedEmployee?.department || ''} ${t.assignedTo || ''} ${t.createdBy || ''}`;
    const active = ['DRAFT', 'APPROVED', 'IN_PROGRESS'].includes(t.status);
    const matchesQuickFilter = quickFilter === 'ALL'
      || (quickFilter === 'ACTIVE' && active)
      || (quickFilter === 'COMPLETED_MONTH' && t.status === 'COMPLETED' && !!t.completedAt && ticketMonthFormatter.format(new Date(t.completedAt)) === currentMonth)
      || (quickFilter === 'OVERDUE' && active && !!t.dueDate && new Date(t.dueDate).getTime() < Date.now());
    return matchesQuickFilter
      && (statusFilter === 'ALL' || t.status === statusFilter)
      && (priorityFilter === 'ALL' || t.priority === priorityFilter)
      && (categoryFilter === 'ALL' || t.category === categoryFilter)
      && matchesSearch(text, search);
  }), [tickets, users, search, quickFilter, currentMonth, statusFilter, priorityFilter, categoryFilter]);
  const sortedTickets = useMemo(() => {
    if (sortColumn === 'status') {
      return [...filtered].sort((a, b) => getTicketStatusSortRank(a.status) - getTicketStatusSortRank(b.status));
    }
    return sortTicketsByStatusAndDueDate(filtered, sortDirection);
  }, [filtered, sortColumn, sortDirection]);

  const activeCount = tickets.filter(t => ['DRAFT', 'APPROVED', 'IN_PROGRESS'].includes(t.status)).length;
  const overdueTickets = useMemo(() => tickets.filter(t =>
    ['DRAFT', 'APPROVED', 'IN_PROGRESS'].includes(t.status)
    && t.dueDate
    && new Date(t.dueDate).getTime() < Date.now()
  ), [tickets]);
  const formatTicketDate = (value: string) => language === 'vi'
    ? formatDateTimeVN(value)
    : new Date(value).toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' });
  const selectQuickFilter = (filter: QuickFilter) => {
    setQuickFilter(current => current === filter ? 'ALL' : filter);
    setStatusFilter('ALL');
  };
  const toggleDueDateSort = () => {
    if (sortColumn === 'dueDate') {
      setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn('dueDate');
      setSortDirection('asc');
    }
  };
  const dueDateSortHeader = () => {
    const isActive = sortColumn === 'dueDate';
    const SortIcon = isActive ? sortDirection === 'asc' ? ArrowUp : ArrowDown : ArrowDownUp;
    const direction = sortDirection === 'asc' ? translate('deskPhone.sortAscending') : translate('deskPhone.sortDescending');
    const label = translate('ticket.dueDate');
    return (
      <button
        type="button"
        onClick={toggleDueDateSort}
        aria-label={`${label}: ${isActive ? direction : translate('deskPhone.sortBy')}`}
        title={`${label}: ${isActive ? direction : translate('deskPhone.sortBy')}`}
        className={`inline-flex items-center gap-1 text-left hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isActive ? 'text-blue-700' : 'text-slate-500'}`}
      >
        {label}<SortIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    );
  };
  const quickFilterCardClass = (filter: QuickFilter) =>
    `w-full text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer hover:border-blue-300 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${quickFilter === filter ? 'border-blue-400 ring-2 ring-blue-400/30' : 'border-slate-200'}`;

  return <div className="table-page">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2"><Ticket className="w-5 h-5 text-blue-600" /> {translate('ticket.title')}</h1>
        <p className="text-xs text-slate-500 mt-1">{translate('ticket.description')}</p>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={onCreateAgent} className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold hover:opacity-90 shadow-sm shadow-blue-600/20 transition-colors">
          <Sparkles className="w-4 h-4" /> {translate('ticket.createWithAgent')}
        </button>
        <button onClick={onCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors">
          <Plus className="w-4 h-4" /> {translate('ticket.create')}
        </button>
      </div>
    </div>

    {overdueTickets.length > 0 && (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4" role="alert">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-red-800">{translate('ticket.overdueWarning')}</div>
            <div className="text-xs text-red-700 mt-1">{translate('ticket.overdueCount').replace('{count}', String(overdueTickets.length))}</div>
            <div className="mt-3 space-y-1.5">
              {overdueTickets.map(ticket => (
                <button key={ticket.id} onClick={() => onView(ticket.id)} className="w-full text-left flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2.5 py-2 text-xs text-red-800 hover:bg-red-100 transition-colors">
                  <span className="font-bold">{ticket.ticketCode}</span>
                  <span className="truncate">{getTicketListTitle(ticket.title, translate)}</span>
                  <span className="text-red-600">{translate('ticket.due')}: {formatTicketDate(ticket.dueDate!)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    )}

    {/* Summary cards */}
    {summary && (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-2xl font-bold text-slate-900">{summary.total}</div>
          <div className="text-xs text-slate-500 mt-1">{translate('ticket.totalManaged')}</div>
        </div>
        <button type="button" onClick={() => selectQuickFilter('ACTIVE')} aria-pressed={quickFilter === 'ACTIVE'} className={quickFilterCardClass('ACTIVE')}>
          <div className="text-2xl font-bold text-blue-600">{activeCount}</div>
          <div className="text-xs text-slate-500 mt-1">{translate('ticket.active')}</div>
        </button>
        <button type="button" onClick={() => selectQuickFilter('COMPLETED_MONTH')} aria-pressed={quickFilter === 'COMPLETED_MONTH'} className={quickFilterCardClass('COMPLETED_MONTH')}>
          <div className="text-2xl font-bold text-emerald-600">{summary.completedThisMonth}</div>
          <div className="text-xs text-slate-500 mt-1">{translate('ticket.completedThisMonth')}</div>
        </button>
        <button type="button" onClick={() => selectQuickFilter('OVERDUE')} aria-pressed={quickFilter === 'OVERDUE'} className={quickFilterCardClass('OVERDUE')}>
          <div className="text-2xl font-bold text-red-600">{summary.overdue}</div>
          <div className="text-xs text-slate-500 mt-1">{translate('ticket.overdue')}</div>
        </button>
      </div>
    )}

    {/* Filters */}
    <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-2 items-center">
      <div className="relative flex-1 min-w-[180px]">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder={translate('ticket.search')} className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
      </div>
      <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
        <option value="ALL">{translate('ticket.allStatuses')}</option>
        {['DRAFT', 'APPROVED', 'IN_PROGRESS', 'COMPLETED'].map(key => <option key={key} value={key}>{translate(`ticket.status.${key}`)}</option>)}
      </select>
      <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
        <option value="ALL">{translate('ticket.allPriorities')}</option>
        {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{translate(`ticket.priority.${key}`)}</option>)}
      </select>
      <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
        <option value="ALL">{translate('ticket.allCategories')}</option>
        {['USER', 'SYSTEM', 'DEVICE', 'NETWORK', 'SOFTWARE', 'OTHER'].map(key => <option key={key} value={key}>{translate(`ticket.category.${key}`)}</option>)}
      </select>
    </div>

    {/* Table */}
    <div className="table-page-panel bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="max-h-[600px] overflow-auto scrollbar-thin">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs text-slate-500 uppercase tracking-wider">
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.titleCode')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.category')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.priority')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.status')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.assignee')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{translate('ticket.createdBy')}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold">{dueDateSortHeader()}</th>
            <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-right">{translate('ticket.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {sortedTickets.map(t => {
            const relatedEmployee = users.find(user => user.id === t.relatedUserId || user.employeeId === t.relatedUserId);
            return (
            <tr key={t.id} className="border-t border-slate-100 hover:bg-slate-50/60">
              <td className="px-4 py-3">
                <div className="font-semibold text-slate-900 max-w-[280px] truncate" title={getTicketListTitle(t.title, translate)}>{getTicketListTitle(t.title, translate)}</div>
                <div className="text-xs text-slate-500">
                  {t.ticketCode}
                  {(t.department || relatedEmployee?.department) && <> · {t.department || relatedEmployee?.department}</>}
                </div>
              </td>
              <td className="px-4 py-3"><span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">{translate(`ticket.category.${t.category}`, t.category)}</span></td>
              <td className="px-4 py-3"><span className={`px-2 py-1 rounded-md text-xs font-bold ${priorityStyles[t.priority] || priorityStyles.MEDIUM}`}>{translate(`ticket.priority.${t.priority}`, t.priority)}</span></td>
              <td className="px-4 py-3">
                <div className="flex flex-col items-start gap-1">
                  <span className={`px-2 py-1 rounded-md border text-xs font-medium ${statusStyles[t.status] || statusStyles.DRAFT}`}>{translate(`ticket.status.${t.status}`, t.status)}</span>
                  {!!t.failedTaskCount && (
                    <span
                      title={translate('ticket.failedTasks').replace('{count}', String(t.failedTaskCount))}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {translate('ticket.failedTasks').replace('{count}', String(t.failedTaskCount))}
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3 text-slate-700">{t.assignedTo || <span className="text-slate-400">—</span>}</td>
              <td className="px-4 py-3 text-slate-700">{t.createdBy || <span className="text-slate-400">—</span>}</td>
              <td className="px-4 py-3 text-slate-600">
                {t.dueDate ? <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatTicketDate(t.dueDate)}</span> : <span className="text-slate-400">—</span>}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-1">
                  <button onClick={() => onView(t.id)} title={translate('ticket.viewDetails')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600"><Eye className="w-4 h-4" /></button>
                </div>
              </td>
            </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 text-sm">{translate('ticket.noMatches')}</td></tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  </div>;
};
