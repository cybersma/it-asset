import React, { useState } from 'react';
import {
  Users,
  Mail,
  Phone,
  Laptop,
  HardDrive,
  Monitor,
  PhoneCall,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Eye,
  X,
} from 'lucide-react';
import { Company, Department, UserEmployee, Laptop as LaptopType, DesktopPC, Monitor as MonitorType, DeskPhone, SoftwareLicense } from '../../../types';
import { formatDateForLocale, isDateWithinRange } from '../../../lib/date-utils';
import { matchesSearch } from '../../../lib/search-utils';
import { useLanguage } from '../../../providers/LanguageProvider';
import { ArchiveDateRange, ArchiveFilterBar } from '../../../components/ArchiveFilterBar';

interface Props {
  users: UserEmployee[];
  laptops: LaptopType[];
  pcs: DesktopPC[];
  monitors: MonitorType[];
  deskPhones: DeskPhone[];
  licenses: SoftwareLicense[];
  departments: Department[];
  companies: Company[];
  selectedCompany: string;
  showCompanyFilter: boolean;
  onCompanyChange: (companyId: string) => void;
  dateRange: ArchiveDateRange;
  onDateRangeChange: (dateRange: ArchiveDateRange) => void;
  onRestore: (user: UserEmployee) => void;
  onPermanentDelete: (user: UserEmployee) => void;
}

/**
 * Bảng "Lưu trữ nhân viên đã nghỉ" — hiển thị nhân viên có status INACTIVE.
 * Được đặt trong trang Kho lưu trữ (tab thứ 2).
 * Nhân viên đã nghỉ chỉ có thao tác Khôi phục / Xóa vĩnh viễn (không chỉnh sửa).
 */
export const ArchivedEmployeesView: React.FC<Props> = ({ users, laptops, pcs, monitors, deskPhones, licenses = [], departments: organizationDepartments, companies, selectedCompany, showCompanyFilter, onCompanyChange, dateRange, onDateRangeChange, onRestore, onPermanentDelete }) => {
  const { t, language } = useLanguage();
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [viewTarget, setViewTarget] = useState<UserEmployee | null>(null);

  const archivedEmployees = users.filter(u =>
    u.status === 'INACTIVE' && (selectedCompany === 'ALL' || u.companyId === selectedCompany)
  );

  const filtered = archivedEmployees.filter(item => {
    const matchSearch = matchesSearch([
      item.employeeId, item.username, item.fullName, item.email,
      item.phone, item.jobTitle, item.department
    ].join(' '), search);
    const matchDept = selectedDept === 'ALL' || item.department === selectedDept;
    return matchSearch && matchDept && isDateWithinRange(item.updatedAt, dateRange.from, dateRange.to);
  });

  const departments = Array.from(new Set([...organizationDepartments.map(department => department.name), ...users.map(u => u.department).filter(Boolean)]));

  const getUserDevices = (user: UserEmployee) => {
    const userLaptops = laptops.filter(l => l.assignedUserId === user.id);
    const userPcs = pcs.filter(p => p.assignedUserId === user.id);
    const userMonitors = monitors.filter(m => m.assignedUserId === user.id);
    const userDeskPhones = deskPhones.filter(phone => phone.assignedUserId === user.id);
    const totalCount = userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length;
    return { userLaptops, userPcs, userMonitors, userDeskPhones, totalCount };
  };

  const getUserLicenses = (user: UserEmployee) => {
    return licenses.filter(lic => {
      const assigned = (lic.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
      return assigned.includes(user.employeeId);
    });
  };

  return (
    <div className="table-page table-page-compact">
      <ArchiveFilterBar search={search} searchPlaceholder={t('users.archivedSearch')} onSearchChange={setSearch} dateRange={dateRange} onDateRangeChange={onDateRangeChange}>
        <select
          value={selectedDept}
          onChange={e => setSelectedDept(e.target.value)}
          className="min-w-0 flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 text-slate-700"
        >
          <option value="ALL">{t('users.allDepartments')} ({departments.length})</option>
          {departments.map(d => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        {showCompanyFilter && <select
          value={selectedCompany}
          onChange={event => onCompanyChange(event.target.value)}
          className="min-w-0 flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 text-slate-700"
        >
          <option value="ALL">{t('asset.allCompanies')}</option>
          {companies.map(company => (
            <option key={company.id} value={company.id}>{company.name}</option>
          ))}
        </select>}
      </ArchiveFilterBar>

      {/* Main Data Table */}
      <div className="table-page-panel bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full text-left border-separate border-spacing-0 min-w-[1200px]">
            <thead>
              <tr className="text-[11px] uppercase font-bold text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.employeeId')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.fullName')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.emailPhone')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.jobTitle')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.startDate')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('archive.date')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.assets')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.notes')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('users.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length > 0 ? (
                filtered.map(u => {
                  const { userLaptops, userPcs, userMonitors, userDeskPhones, totalCount } = getUserDevices(u);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 group transition-colors">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900 whitespace-nowrap">{u.employeeId}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{u.fullName}</span>
                          <span className="text-[10px] font-normal px-1.5 py-0.2 bg-slate-200 text-slate-600 rounded">{t('users.statusInactive')}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                        <div className="flex items-center gap-1 text-slate-700 font-medium">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{u.email}</span>
                        </div>
                        {u.phone && (
                          <div className="flex items-center gap-1 text-slate-500 font-mono text-[11px] mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{u.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap font-medium text-xs">{u.department}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">{u.jobTitle}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs font-mono">{formatDate(u.startDate)}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs font-mono">{formatDate(u.updatedAt)}</td>
                      <td className="px-4 py-3">
                        <div>
                          {totalCount > 0 ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                <AlertCircle className="w-3 h-3 text-amber-600" />
                                {t('users.retirementUnreturned').replace('{count}', String(totalCount))}
                              </span>
                              {userLaptops.map(l => (
                                <span key={l.id} className="text-[11px] font-mono text-rose-700 bg-rose-50 px-1 rounded border border-rose-200">{l.serialNumber}</span>
                              ))}
                              {userPcs.map(p => (
                                <span key={p.id} className="text-[11px] font-mono text-rose-700 bg-rose-50 px-1 rounded border border-rose-200">{p.pcNumber}</span>
                              ))}
                              {userMonitors.map(m => (
                                <span key={m.id} className="text-[11px] font-mono text-rose-700 bg-rose-50 px-1 rounded border border-rose-200">{m.monitorNumber}</span>
                              ))}
                              {userDeskPhones.map(phone => (
                                <span key={phone.id} className="text-[11px] font-mono text-rose-700 bg-rose-50 px-1 rounded border border-rose-200">{phone.phoneNumber || phone.deviceCode}</span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {t('users.allAssetsReturned')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">{u.notes || '--'}</td>
                      <td className="px-4 py-3 whitespace-nowrap bg-white group-hover:bg-slate-50 sticky right-0 z-10 border-l border-slate-100 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setViewTarget(u)}
                            title={t('users.viewDetails')}
                            aria-label={t('users.viewDetails')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors text-[11px] font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" /> {t('users.view')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-medium text-xs">{t('users.archivedEmpty')}</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div>{t('users.showing')} <strong>{filtered.length}</strong> / <strong>{archivedEmployees.length}</strong> {t('users.employeeCountArchived')}</div>
          <div className="text-slate-400 font-mono">public.users</div>
        </div>
      </div>

      {/* MODAL: XEM CHI TIẾT NHÂN VIÊN ĐÃ NGHỈ */}
      {viewTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={event => {
            if (event.target === event.currentTarget) setViewTarget(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-5 pb-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center border border-slate-200">
                  <Users className="w-5 h-5 text-slate-600" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{viewTarget.fullName}</h3>
                  <p className="text-xs text-slate-500 font-mono">{viewTarget.employeeId}</p>
                </div>
              </div>
              <button onClick={() => setViewTarget(null)} title={t('users.closeDetails')} aria-label={t('users.closeDetails')} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.department')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.department}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.jobTitle')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.jobTitle || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.startDate')}</div>
                <div className="font-semibold text-slate-800">{formatDate(viewTarget.startDate)}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.status')}</div>
                <div className="font-semibold text-amber-600">{t('users.statusInactive')}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.email')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.email || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.phone')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.phone || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.notes')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.notes || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-1.5">{t('users.assets')}</div>
                {(() => {
                  const { userLaptops, userPcs, userMonitors, userDeskPhones } = getUserDevices(viewTarget);
                  const userLicenses = getUserLicenses(viewTarget);
                  const hasAny = userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length + userLicenses.length > 0;
                  if (!hasAny) return <div className="text-slate-400 italic text-xs">{t('users.notAssigned')}</div>;
                  return <div className="flex flex-wrap gap-1.5">
                    {userLaptops.map(l => <span key={l.id} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded text-[11px] font-mono"><Laptop className="w-3 h-3" /> {l.serialNumber}</span>)}
                    {userPcs.map(p => <span key={p.id} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded text-[11px] font-mono"><HardDrive className="w-3 h-3" /> {p.pcNumber}</span>)}
                    {userMonitors.map(m => <span key={m.id} className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded text-[11px] font-mono"><Monitor className="w-3 h-3" /> {m.monitorNumber}</span>)}
                    {userDeskPhones.map(phone => <span key={phone.id} className="inline-flex items-center gap-1 rounded border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] text-cyan-700"><PhoneCall className="h-3 w-3" /> {phone.phoneNumber || phone.deviceCode}</span>)}
                    {userLicenses.map(lic => <span key={lic.id} className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px]"><KeyRound className="w-3 h-3" /> {lic.softwareName}</span>)}
                  </div>;
                })()}
              </div>
            </div>

            </div>

            <div className="shrink-0 px-5 pt-3 pb-5 border-t border-slate-100 bg-white flex flex-wrap justify-end gap-2">
              <button
                onClick={() => {
                  onPermanentDelete(viewTarget);
                  setViewTarget(null);
                }}
                className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold"
              >
                {t('users.permanentDelete')}
              </button>
              <button
                onClick={() => {
                  onRestore(viewTarget);
                  setViewTarget(null);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold"
              >
                {t('users.restore')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};