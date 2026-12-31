import React, { useState } from 'react';
import { RotateCcw, Trash2, Eye, X, Bot, Wrench, Laptop, ListChecks, History, Clock } from 'lucide-react';
import { matchesSearch } from '../../../lib/search-utils';
import { isDateWithinRange } from '../../../lib/date-utils';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getTicketDeviceTypeLabel, getTicketPresentation, getTicketTaskAction, getTicketTaskTitle } from '../task-labels';
import { ArchiveDateRange, ArchiveFilterBar } from '../../../components/ArchiveFilterBar';
import { Company, UserEmployee } from '../../../types';
import { translateKnownError } from '../../../lib/localized-errors';

interface Props {
  items: any[];
  users: UserEmployee[];
  companies: Company[];
  selectedCompany: string;
  showCompanyFilter: boolean;
  onCompanyChange: (companyId: string) => void;
  dateRange: ArchiveDateRange;
  onDateRangeChange: (dateRange: ArchiveDateRange) => void;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
}

const taskStatusStyles: Record<string, string> = {
  PENDING: 'bg-slate-100 text-slate-600', SCHEDULED: 'bg-amber-50 text-amber-700',
  RUNNING: 'bg-blue-50 text-blue-700', DONE: 'bg-emerald-50 text-emerald-700',
  FAILED: 'bg-red-50 text-red-700', SKIPPED: 'bg-slate-100 text-slate-500'
};

export const TicketArchiveView: React.FC<Props> = ({ items, users, companies, selectedCompany, showCompanyFilter, onCompanyChange, dateRange, onDateRangeChange, onRestore, onPermanentDelete }) => {
  const { t, language } = useLanguage();
  const [viewTarget, setViewTarget] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const formatDate = (value: string) => new Date(value).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'Asia/Ho_Chi_Minh' });

  const matchesCompany = (item: any) => {
    if (selectedCompany === 'ALL') return true;
    const ticket = item.snapshotData?.ticket || {};
    const relatedUser = users.find(user =>
      user.id === ticket.relatedUserId || user.employeeId === ticket.relatedUserId
    );
    const taskCompanyId = ticket.tasks?.find((task: any) => task.params?.companyId)?.params?.companyId;
    return (ticket.companyId || taskCompanyId || relatedUser?.companyId) === selectedCompany;
  };
  const filtered = items.filter(item => {
    const snap = item.snapshotData?.ticket || {};
    const text = `${item.ticketCode} ${snap.title || ''} ${snap.assignedTo || ''} ${snap.createdBy || ''} ${item.archiveReason || ''}`;
    return (statusFilter === 'ALL' || snap.status === statusFilter)
      && matchesCompany(item)
      && matchesSearch(text, search)
      && isDateWithinRange(item.archivedAt, dateRange.from, dateRange.to);
  });

  return <div className="table-page table-page-compact">
    <ArchiveFilterBar search={search} searchPlaceholder={t('ticket.archiveSearch')} onSearchChange={setSearch} dateRange={dateRange} onDateRangeChange={onDateRangeChange}>
      <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30">
        <option value="ALL">{t('ticket.allStatuses')}</option>
        {['DRAFT', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED'].map(key => <option key={key} value={key}>{t(`ticket.status.${key}`)}</option>)}
      </select>
      {showCompanyFilter && <select value={selectedCompany} onChange={event => onCompanyChange(event.target.value)} className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30">
        <option value="ALL">{t('asset.allCompanies')}</option>
        {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
      </select>}
    </ArchiveFilterBar>

    <div className="table-page-panel bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-xs">
        <thead>
          <tr className="bg-slate-50 text-left text-[10px] text-slate-500 uppercase tracking-wider">
            <th className="px-4 py-3 font-semibold">{t('ticket.code')}</th>
            <th className="px-4 py-3 font-semibold">{t('ticket.titleLabel')}</th>
            <th className="px-4 py-3 font-semibold">{t('ticket.status')}</th>
            <th className="px-4 py-3 font-semibold">{t('ticket.archiveReason')}</th>
            <th className="px-4 py-3 font-semibold">{t('ticket.archivedAt')}</th>
            <th className="px-4 py-3 font-semibold text-right">{t('ticket.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filtered.map(item => {
            const snap = item.snapshotData?.ticket || {};
            const ticketPresentation = getTicketPresentation({
              ...snap,
              tasks: item.snapshotData?.tasks || []
            }, t);
            return (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-semibold text-slate-900">{item.ticketCode}</td>
                <td className="px-4 py-3 text-slate-700">{ticketPresentation.title || '—'}</td>
                <td className="px-4 py-3"><span className="px-2 py-1 rounded-md border text-xs font-medium bg-slate-100 text-slate-500">{snap.status ? t(`ticket.status.${snap.status}`, snap.status) : '—'}</span></td>
                <td className="px-4 py-3 text-slate-500">{item.archiveReason || '—'}</td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDate(item.archivedAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => setViewTarget(item)} title={t('ticket.archiveView')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600"><Eye className="w-4 h-4" /></button>
                    <button onClick={() => onRestore(item.id)} title={t('ticket.restore')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-emerald-600"><RotateCcw className="w-4 h-4" /></button>
                    <button onClick={() => onPermanentDelete(item.id)} title={t('ticket.deletePermanently')} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400 text-sm">{t('ticket.noArchived')}</td></tr>}
        </tbody>
      </table>
      </div>
    </div>

    {/* View modal — hiển thị ticket bình thường (không raw JSON) */}
    {viewTarget && (() => {
      const snap = viewTarget.snapshotData || {};
      const ticket = snap.ticket || {};
      const tasks = snap.tasks || [];
      const audit = snap.audit || [];
      const presentation = getTicketPresentation(ticket, t);
      const userInfoTask = tasks.find((task: any) => task.action === 'update_user_info');
      const employeeId = userInfoTask?.result?.data?.employeeId
        || userInfoTask?.params?.employeeId
        || users.find(user => user.id === ticket.relatedUserId || user.employeeId === ticket.relatedUserId)?.employeeId
        || ticket.relatedUserId;
      const isResignationTicket = ticket.title?.startsWith('Nghỉ việc:')
        || tasks.some((task: any) => task.action === 'update_user_status' && task.params?.status === 'INACTIVE');
      return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={event => {
            if (event.target === event.currentTarget) setViewTarget(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-start justify-between shrink-0 bg-white rounded-t-2xl">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-md">{viewTarget.ticketCode}</span>
                  <span className="px-2 py-1 rounded-md border text-xs font-medium bg-slate-100 text-slate-500">{t(`ticket.status.${ticket.status}`, ticket.status)}</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-2">{presentation.title}</h2>
                {presentation.description && <p className="text-sm text-slate-500 mt-1">{presentation.description}</p>}
              </div>
              <button onClick={() => setViewTarget(null)} title={t('ticket.close')} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
            {/* Meta info */}
            <div className="px-5 py-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm border-b border-slate-100">
              <div><div className="text-xs text-slate-400">{t('ticket.type')}</div><div className="font-medium text-slate-700">{ticket.category ? t(`ticket.category.${ticket.category}`, ticket.category) : '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.severity')}</div><div className="font-medium text-slate-700">{ticket.priority ? t(`ticket.priority.${ticket.priority}`, ticket.priority) : '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.assignedTo')}</div><div className="font-medium text-slate-700">{ticket.assignedTo || '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.createdBy')}</div><div className="font-medium text-slate-700">{ticket.createdBy || '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.dueDateFull')}</div><div className="font-medium text-slate-700">{ticket.dueDate ? formatDate(ticket.dueDate) : '—'}</div></div>
              {isResignationTicket && <div><div className="text-xs text-slate-400">{t('ticket.lastWorkingDate')}</div><div className="font-medium text-slate-700">{ticket.lastWorkingDate ? formatDate(ticket.lastWorkingDate) : '—'}</div></div>}
              <div><div className="text-xs text-slate-400">{t('ticket.createdAt')}</div><div className="font-medium text-slate-700">{ticket.createdAt ? formatDate(ticket.createdAt) : '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.relatedEmployee')}</div><div className="font-medium text-slate-700">{employeeId || '—'}</div></div>
              <div><div className="text-xs text-slate-400">{t('ticket.archiveReason')}</div><div className="font-medium text-slate-700">{viewTarget.archiveReason || '—'}</div></div>
            </div>

            {/* Tasks */}
            <div className="px-5 py-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3"><ListChecks className="w-4 h-4 text-blue-600" /> {t('ticket.taskHistory')}</h3>
              <div className="space-y-2">
                {tasks.map((task: any) => (
                  <div key={task.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                    <span className={`p-1.5 rounded-lg ${task.taskType === 'AUTO' ? 'bg-blue-100 text-blue-600' : task.taskType === 'DEVICE' ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}>
                      {task.taskType === 'AUTO' ? <Bot className="w-4 h-4" /> : task.taskType === 'DEVICE' ? <Laptop className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-slate-800 text-sm">{getTicketTaskTitle(task, t)}</div>
                      <div className="text-xs text-slate-400">
                        {task.taskType === 'AUTO' && task.action && <span className="mr-2">{t('ticket.actionLabel')}: {getTicketTaskAction(task.action, t)}</span>}
                        {task.scheduledAt && <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDate(task.scheduledAt)}</span>}
                      </div>
                      {task.params?.devices && task.params.devices.length > 0 && (
                        <div className="text-xs text-slate-500 mt-1">{t('ticket.devices')}: {task.params.devices.map((device: any) => {
                          const phoneNumber = device.type === 'desk_phone' ? (device.phoneNumber || device.extension) : '';
                          return `${getTicketDeviceTypeLabel(device.type, t)} ${device.code}${phoneNumber ? ` (${phoneNumber})` : ''}`;
                        }).join(', ')}</div>
                      )}
                      {task.result && task.result.error && !(task.action === 'update_mailing_membership' && task.status === 'PENDING') && <div className="text-xs text-red-500 mt-1">{translateKnownError(task.result.error, t) || task.result.error}</div>}
                    </div>
                    <span className={`px-2 py-1 rounded-md text-xs font-medium ${taskStatusStyles[task.status] || taskStatusStyles.PENDING}`}>{t(`ticket.taskStatus.${task.status}`, task.status)}</span>
                  </div>
                ))}
                {tasks.length === 0 && <div className="text-center text-slate-400 text-sm py-4">{t('ticket.noTasks')}</div>}
              </div>
            </div>

            {/* Audit */}
            <div className="px-5 py-4 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3"><History className="w-4 h-4 text-slate-500" /> {t('ticket.auditHistory')}</h3>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {audit.map((a: any, i: number) => (
                  <div key={i} className="flex items-start gap-2 text-xs">
                    <span className="text-slate-400 whitespace-nowrap">{formatDate(a.timestamp)}</span>
                    <span className="font-semibold text-slate-600 whitespace-nowrap">{a.action}</span>
                    <span className="text-slate-500">{a.details}</span>
                    {a.performedBy && <span className="text-slate-400">— {a.performedBy}</span>}
                  </div>
                ))}
                {audit.length === 0 && <div className="text-slate-400 text-sm">{t('ticket.noHistory')}</div>}
              </div>
            </div>
            </div>
          </div>
        </div>
      );
    })()}
  </div>;
};
