import React from 'react';
import { BarChart3, Ticket, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { TicketSummary } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';

const barColors = ['bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-red-500', 'bg-slate-400', 'bg-purple-500', 'bg-cyan-500'];

export const TicketSummaryView: React.FC<{ summary: TicketSummary | null }> = ({ summary }) => {
  const { t } = useLanguage();
  if (!summary) return <div className="text-center text-slate-400 py-10">{t('ticket.noSummary')}</div>;

  const maxStatus = Math.max(1, ...summary.byStatus.map(s => s.count));
  const maxCategory = Math.max(1, ...summary.byCategory.map(c => c.count));
  const maxPriority = Math.max(1, ...summary.byPriority.map(p => p.count));
  const maxAssignee = Math.max(1, ...summary.byAssignee.map(a => a.count));

  return <div className="space-y-5">
    <div>
      <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2"><BarChart3 className="w-5 h-5 text-blue-600" /> {t('ticket.summaryTitle')}</h1>
      <p className="text-xs text-slate-500 mt-1">{t('ticket.summaryDescription')}</p>
    </div>

    {/* KPI cards */}
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 text-slate-400"><Ticket className="w-4 h-4" /><span className="text-xs">{t('ticket.total')}</span></div>
        <div className="text-3xl font-bold text-slate-900 mt-2">{summary.total}</div>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 text-slate-400"><CheckCircle2 className="w-4 h-4" /><span className="text-xs">{t('ticket.completedThisMonth')}</span></div>
        <div className="text-3xl font-bold text-emerald-600 mt-2">{summary.completedThisMonth}</div>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 text-slate-400"><Clock className="w-4 h-4" /><span className="text-xs">{t('ticket.createdThisMonth')}</span></div>
        <div className="text-3xl font-bold text-blue-600 mt-2">{summary.createdThisMonth}</div>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 text-slate-400"><AlertTriangle className="w-4 h-4" /><span className="text-xs">{t('ticket.overdue')}</span></div>
        <div className="text-3xl font-bold text-red-600 mt-2">{summary.overdue}</div>
      </div>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* By status */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-4">{t('ticket.byStatus')}</h3>
        <div className="space-y-3">
          {summary.byStatus.map((s, i) => (
            <div key={s.status}>
              <div className="flex justify-between text-xs mb-1"><span className="text-slate-600">{t(`ticket.status.${s.status}`, s.status)}</span><span className="font-bold text-slate-800">{s.count}</span></div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${barColors[i % barColors.length]} rounded-full`} style={{ width: `${(s.count / maxStatus) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>

      {/* By category */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-4">{t('ticket.byCategory')}</h3>
        <div className="space-y-3">
          {summary.byCategory.map((c, i) => (
            <div key={c.category}>
              <div className="flex justify-between text-xs mb-1"><span className="text-slate-600">{t(`ticket.category.${c.category}`, c.category)}</span><span className="font-bold text-slate-800">{c.count}</span></div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${barColors[i % barColors.length]} rounded-full`} style={{ width: `${(c.count / maxCategory) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>

      {/* By priority */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-4">{t('ticket.byPriority')}</h3>
        <div className="space-y-3">
          {summary.byPriority.map((p, i) => (
            <div key={p.priority}>
              <div className="flex justify-between text-xs mb-1"><span className="text-slate-600">{t(`ticket.priority.${p.priority}`, p.priority)}</span><span className="font-bold text-slate-800">{p.count}</span></div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${barColors[i % barColors.length]} rounded-full`} style={{ width: `${(p.count / maxPriority) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>

      {/* By assignee */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-4">{t('ticket.byAssignee')}</h3>
        <div className="space-y-3">
          {summary.byAssignee.map((a, i) => (
            <div key={a.assignee}>
              <div className="flex justify-between text-xs mb-1"><span className="text-slate-600">{a.assignee}</span><span className="font-bold text-slate-800">{a.count}</span></div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${barColors[i % barColors.length]} rounded-full`} style={{ width: `${(a.count / maxAssignee) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>;
};
