import React, { useMemo, useState } from 'react';
import { Archive, Boxes, Eye, RotateCcw, Trash2, Users, X, Ticket } from 'lucide-react';
import { ArchivedAsset, Company, Department, UserEmployee, Laptop as LaptopType, DesktopPC, Monitor as MonitorType, DeskPhone, SoftwareLicense } from '../types';
import { ArchivedEmployeesView } from './ArchivedEmployeesView';
import { TicketArchiveView } from './TicketArchiveView';
import { matchesSearch } from '../lib/search-utils';
import { isDateWithinRange } from '../lib/date-utils';
import { useLanguage } from '../providers/LanguageProvider';
import { ArchiveDateRange, ArchiveFilterBar } from './ArchiveFilterBar';
import { useSystemSettings } from '../providers/SystemSettingsProvider';

interface Props {
  items: ArchivedAsset[];
  users: UserEmployee[];
  laptops: LaptopType[];
  pcs: DesktopPC[];
  monitors: MonitorType[];
  deskPhones: DeskPhone[];
  licenses: SoftwareLicense[];
  departments: Department[];
  companies: Company[];
  archivedTickets?: any[];
  onRestore: (item: ArchivedAsset) => void;
  onPermanentDelete: (item: ArchivedAsset, onSuccess: () => void) => void;
  onRestoreUser: (user: UserEmployee) => void;
  onPermanentDeleteUser: (user: UserEmployee) => void;
  onRestoreTicket?: (id: string) => void;
  onPermanentDeleteTicket?: (id: string) => void;
}

const labels: Record<string, string> = {
  laptops: 'Laptop',
  desktop_pcs: 'PC',
  monitors: 'Màn hình',
  desk_phones: 'Điện thoại bàn',
  network_devices: 'Thiết bị mạng',
  software_licenses: 'License'
};

const getTitle = (item: ArchivedAsset) => {
  const data = item.snapshotData;
  return data.serialNumber || data.pcNumber || data.monitorNumber || data.deviceCode || data.deviceName || data.softwareName || item.assetCode;
};

const fieldLabels: Record<string, string> = {
  serialNumber: 'Số Serial', pcNumber: 'Mã PC', monitorNumber: 'Mã màn hình', deviceName: 'Tên thiết bị', deviceCode: 'Mã thiết bị',
  softwareName: 'Tên phần mềm', phoneNumber: 'Số điện thoại/extension', model: 'Model', brandName: 'Hãng', cpu: 'CPU', storage: 'Ổ cứng', ram: 'RAM',
  macAddress: 'MAC', ipAddress: 'IP', currentOs: 'Hệ điều hành', officeVer: 'Office', employeeName: 'Nhân viên',
  department: 'Phòng ban', status: 'Trạng thái', purchaseDate: 'Ngày mua', warrantyUntil: 'Bảo hành đến',
  hoDate: 'Ngày bàn giao', returnDate: 'Ngày thu hồi', price: 'Giá', vendorName: 'Nhà cung cấp',
  licenseType: 'Loại bản quyền', billingCycle: 'Chu kỳ', seatsTotal: 'Seats tổng', seatsUsed: 'Seats dùng',
  expirationDate: 'Hết hạn', assignedTo: 'Cấp cho', licenseKey: 'Khóa bản quyền', notes: 'Ghi chú',
  location: 'Vị trí', deviceType: 'Loại thiết bị'
};

export const ArchiveView: React.FC<Props> = ({ items, users, laptops, pcs, monitors, deskPhones, licenses, departments, companies, archivedTickets = [], onRestore, onPermanentDelete, onRestoreUser, onPermanentDeleteUser, onRestoreTicket, onPermanentDeleteTicket }) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  const typeLabel = (sourceTable: string) => t(`archive.type.${sourceTable}`, labels[sourceTable] || sourceTable);
  const [subTab, setSubTab] = useState<'assets' | 'employees' | 'tickets'>('assets');
  const [search, setSearch] = useState('');
  const [sourceTable, setSourceTable] = useState('ALL');
  const [selectedCompany, setSelectedCompany] = useState(() => companySelectorEnabled ? defaultFilterCompanyId || 'ALL' : 'ALL');
  const [dateRange, setDateRange] = useState<ArchiveDateRange>({ from: '', to: '', period: 'ALL' });
  const [viewTarget, setViewTarget] = useState<ArchivedAsset | null>(null);
  const companyUsers = users.filter(user => selectedCompany === 'ALL' || user.companyId === selectedCompany);
  const companyAssets = items.filter(item =>
    selectedCompany === 'ALL' || item.snapshotData?.companyId === selectedCompany
  );
  const ticketCompanyId = (item: any) => {
    const ticket = item.snapshotData?.ticket || {};
    const taskCompanyId = ticket.tasks?.find((task: any) => task.params?.companyId)?.params?.companyId;
    return ticket.companyId || taskCompanyId || users.find(user =>
      user.id === ticket.relatedUserId || user.employeeId === ticket.relatedUserId
    )?.companyId;
  };
  const companyTickets = archivedTickets.filter(item =>
    selectedCompany === 'ALL' || ticketCompanyId(item) === selectedCompany
  );
  const filtered = useMemo(() => items.filter(item => {
    const text = `${getTitle(item)} ${item.assetCode} ${item.sourceTable}`;
    return (sourceTable === 'ALL' || item.sourceTable === sourceTable)
      && (selectedCompany === 'ALL' || item.snapshotData?.companyId === selectedCompany)
      && matchesSearch(text, search)
      && isDateWithinRange(item.archivedAt, dateRange.from, dateRange.to);
  }), [items, search, sourceTable, selectedCompany, dateRange.from, dateRange.to]);

  const snapshotFields = (item: ArchivedAsset) => Object.entries(item.snapshotData)
    .filter(([key, value]) => value !== null && value !== undefined && value !== '' && !['id', 'createdAt', 'updatedAt'].includes(key))
    .map(([key, value]) => ({ label: t(`archive.field.${key}`, fieldLabels[key] || key), value: String(value) }));

  const inactiveCount = companyUsers.filter(u => u.status === 'INACTIVE').length;

  return <div className="table-page">
    <div><h1 className="text-xl font-bold text-slate-900 flex items-center gap-2"><Archive className="w-5 h-5 text-slate-600" /> {t('archive.title')}</h1><p className="text-xs text-slate-500 mt-1">{t('archive.description')}</p></div>

    {/* Sub-tabs */}
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
      <button onClick={() => setSubTab('assets')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${subTab === 'assets' ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
        <Boxes className="w-4 h-4" />
        <span>{t('archive.assets')}</span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'assets' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>{companyAssets.length}</span>
      </button>
      <button onClick={() => setSubTab('employees')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${subTab === 'employees' ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
        <Users className="w-4 h-4" />
        <span>{t('archive.employees')}</span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'employees' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>{inactiveCount}</span>
      </button>
      <button onClick={() => setSubTab('tickets')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${subTab === 'tickets' ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
        <Ticket className="w-4 h-4" />
        <span>{t('nav.tickets')}</span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'tickets' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>{companyTickets.length}</span>
      </button>
    </div>

    {subTab === 'tickets' ? (
      <TicketArchiveView items={archivedTickets} users={users} companies={companies} selectedCompany={selectedCompany} showCompanyFilter={companySelectorEnabled} onCompanyChange={setSelectedCompany} dateRange={dateRange} onDateRangeChange={setDateRange} onRestore={onRestoreTicket || (() => {})} onPermanentDelete={onPermanentDeleteTicket || (() => {})} />
    ) : subTab === 'employees' ? (
      <ArchivedEmployeesView users={users} laptops={laptops} pcs={pcs} monitors={monitors} deskPhones={deskPhones} licenses={licenses} departments={departments} companies={companies} selectedCompany={selectedCompany} showCompanyFilter={companySelectorEnabled} onCompanyChange={setSelectedCompany} dateRange={dateRange} onDateRangeChange={setDateRange} onRestore={onRestoreUser} onPermanentDelete={onPermanentDeleteUser} />
    ) : (
    <div className="table-page table-page-compact">
      <ArchiveFilterBar search={search} searchPlaceholder={t('archive.search')} onSearchChange={setSearch} dateRange={dateRange} onDateRangeChange={setDateRange}>
        <select value={sourceTable} onChange={e => setSourceTable(e.target.value)} className="min-w-0 flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"><option value="ALL">{t('archive.allTypes')}</option>{Object.keys(labels).map(value => <option key={value} value={value}>{typeLabel(value)}</option>)}</select>
        {companySelectorEnabled && <select value={selectedCompany} onChange={event => setSelectedCompany(event.target.value)} className="min-w-0 flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"><option value="ALL">{t('asset.allCompanies')}</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select>}
      </ArchiveFilterBar>
      <div className="table-page-panel bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr><th className="px-4 py-3">{t('archive.type')}</th><th className="px-4 py-3">{t('archive.asset')}</th><th className="px-4 py-3">{t('archive.reason')}</th><th className="px-4 py-3">{t('archive.date')}</th><th className="px-4 py-3 text-right">{t('archive.actions')}</th></tr></thead><tbody className="divide-y divide-slate-100">{filtered.map(item => <tr key={item.id} className="hover:bg-slate-50"><td className="px-4 py-3 font-semibold">{typeLabel(item.sourceTable)}</td><td className="px-4 py-3"><div className="font-bold text-slate-800">{getTitle(item)}</div><div className="font-mono text-[10px] text-slate-400">{item.assetCode}</div></td><td className="px-4 py-3 text-slate-600">{item.archiveReason || t('archive.noReason')}</td><td className="px-4 py-3 text-slate-500 whitespace-nowrap">{new Date(item.archivedAt).toLocaleString(locale, { timeZone: 'Asia/Ho_Chi_Minh' })}</td><td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={() => setViewTarget(item)} title={t('archive.viewDetails')} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors text-[11px] font-semibold"><Eye className="w-3.5 h-3.5" /> {t('archive.view')}</button></div></td></tr>)}{filtered.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-400">{t('archive.empty')}</td></tr>}</tbody></table></div>
      </div>
    </div>
    )}

    {viewTarget && (
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={event => {
          if (event.target === event.currentTarget) setViewTarget(null);
        }}
      >
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between p-5 pb-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100 text-amber-600"><Archive className="w-5 h-5" /></div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">{getTitle(viewTarget)}</h3>
                <p className="text-xs text-slate-500">{typeLabel(viewTarget.sourceTable)} • {t('archive.archivedAt')}: {new Date(viewTarget.archivedAt).toLocaleString(locale, { timeZone: 'Asia/Ho_Chi_Minh' })} • {viewTarget.archivedBy}</p>
              </div>
            </div>
            <button onClick={() => setViewTarget(null)} className="text-slate-400 hover:text-slate-600 p-1"><X className="w-5 h-5" /></button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs">
            <div className="font-bold text-amber-800 mb-1">{t('archive.reason')}</div>
            <div className="text-slate-700">{viewTarget.archiveReason || t('archive.noReason')}</div>
          </div>

          <div className="text-[10px] font-bold uppercase text-slate-400 border-b border-slate-100 pb-1">{t('archive.previousData')}</div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {snapshotFields(viewTarget).map((field, idx) => (
              <div key={idx} className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{field.label}</div>
                <div className="font-semibold text-slate-800 break-all">{field.value}</div>
              </div>
            ))}
          </div>

          </div>

          <div className="shrink-0 px-5 pt-3 pb-5 border-t border-slate-100 bg-white flex flex-wrap justify-end gap-2">
            <button onClick={() => onPermanentDelete(viewTarget, () => setViewTarget(null))} className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold"><Trash2 className="w-3.5 h-3.5 inline-block mr-1" /> {t('archive.deletePermanently')}</button>
            <button onClick={() => { setViewTarget(null); onRestore(viewTarget); }} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold"><RotateCcw className="w-3.5 h-3.5 inline-block mr-1" /> {t('archive.restore')}</button>
          </div>
        </div>
      </div>
    )}
  </div>;
};
