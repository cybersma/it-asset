import React, { useMemo, useState } from 'react';
import { ExternalLink, Plus, Router, Search, Server } from 'lucide-react';
import { Company, NetworkDevice, Site } from '../types';
import { RowActions } from './RowActions';
import { DetailModal } from './DetailModal';
import { organizationNames } from '../lib/organization';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { formatDateForLocale } from '../lib/date-utils';
import { matchesSearch } from '../lib/search-utils';
import { useLanguage } from '../providers/LanguageProvider';

interface Props {
  items: NetworkDevice[];
  companies: Company[];
  sites: Site[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAdd: (companyId: string) => void;
  onCompanyFilterChange?: (companyId: string) => void;
  onEdit: (item: NetworkDevice) => void;
  canEdit?: boolean;
}

const labels: Record<string, string> = {
  ROUTER: 'Router',
  FIREWALL: 'Firewall',
  SWITCH: 'Switch',
  PRINTER: 'Printer',
  ACCESS_POINT: 'Access Point',
  SERVER: 'Server',
  OTHER: 'Other'
};

export const NetworkDevicesView: React.FC<Props> = ({
  items, companies, sites, initialSearch = '', detailId, onOpenDetail, onCloseDetail, onAdd, onCompanyFilterChange, onEdit,  canEdit = true
}) => {
  const { language, t } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const names = organizationNames(companies, sites);
  const formatDate = (value?: string | Date | null) =>
    formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const deviceTypeLabel = (value?: string) =>
    value ? t(`network.deviceType.${value}`, labels[value] || value) : '--';
  const statusLabel = (value?: string) =>
    value ? t(`status.${value}`, value) : '--';
  const [search, setSearch] = useState(initialSearch);
  const [type, setType] = useState('ALL');
  const [selectedCompany, setSelectedCompany] = useState(() => defaultFilterCompanyId || 'ALL');
  const [viewTarget, setViewTarget] = useState<NetworkDevice | null>(null);

  const openDetail = (item: NetworkDevice) => {
    setViewTarget(item);
    onOpenDetail?.(item.id);
  };
  const closeDetail = () => {
    setViewTarget(null);
    onCloseDetail?.();
  };

  React.useEffect(() => {
    if (!detailId) {
      setViewTarget(null);
      return;
    }
    const item = items.find(device => device.id === detailId);
    if (item) setViewTarget(item);
    else onCloseDetail?.();
  }, [detailId, items]);

  const filtered = useMemo(
    () =>
      items.filter(
        item =>
          matchesSearch(Object.values(item).join(' '), search) &&
              (type === 'ALL' || item.deviceType === type) &&
              (!companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany)
      ),
            [items, search, type, selectedCompany, companySelectorEnabled]
  );
  const companyItems = items.filter(item =>
    !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany
  );
  const cost = companyItems.reduce((sum, item) => sum + Number(item.price || 0), 0);

  return (
    <div className="table-page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t('network.title')}</h1>
          <p className="text-xs text-slate-500 mt-1">{t('network.description')}</p>
        </div>
        {canEdit && (
          <button onClick={() => onAdd(selectedCompany)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
            <Plus className="w-4 h-4" /> {t('network.add')}
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          [t('network.totalDevices'), companyItems.length],
          [t('network.operational'), companyItems.filter(i => i.status === 'IN_USE').length],
          [t('network.underMaintenance'), companyItems.filter(i => i.status === 'MAINTENANCE').length],
          [t('network.totalInvestment'), `${(cost / 1000000).toFixed(1)}M`]
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase font-bold text-slate-400">{label}</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{value}</div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="table-page-panel bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('network.search')}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <select value={type} onChange={e => setType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-xs">
            <option value="ALL">{t('network.allTypes')}</option>
            {Object.entries(labels).map(([value, label]) => (
              <option key={value} value={value}>{deviceTypeLabel(value) || label}</option>
            ))}
          </select>
          {companySelectorEnabled && <select value={selectedCompany} onChange={e => {
            setSelectedCompany(e.target.value);
            onCompanyFilterChange?.(e.target.value);
          }} className="px-3 py-2 border border-slate-200 rounded-lg text-xs">
            <option value="ALL">{t('network.allCompanies')}</option>
            {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>}
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="p-3">{t('network.device')}</th>
                <th className="p-3">{t('network.type')}</th>
                <th className="p-3">IP / MAC</th>
                <th className="p-3">{t('network.location')}</th>
                <th className="p-3">{t('network.warranty')}</th>
                <th className="p-3">{t('asset.status')}</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(item => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="p-3">
                    <div className="font-bold text-slate-800">{item.deviceName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{item.deviceCode} · {item.brandName} {item.model}</div>
                  </td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1 text-slate-700">
                      <Router className="w-3 h-3" />{deviceTypeLabel(item.deviceType)}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-slate-600">
                    {item.ipAddress}
                    <br /><span className="text-[10px] text-slate-400">{item.macAddress}</span>
                  </td>
                  <td className="p-3 text-slate-600">{item.location}</td>
                  <td className="p-3 text-slate-600">{formatDate(item.warrantyUntil)}</td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded-full font-semibold ${item.status === 'MAINTENANCE' ? 'bg-amber-50 text-amber-700' : item.status === 'DISPOSED' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'}`}>{statusLabel(item.status)}</span>
                  </td>
                  <td className="p-3">
                    <div className="flex gap-1 justify-end">
                      {item.managementUrl && (
                        <a href={item.managementUrl} target="_blank" rel="noreferrer" className="p-1.5 text-blue-600" title={t('network.openManagementPage')}>
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                      <RowActions onView={() => openDetail(item)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <div className="p-10 text-center text-sm text-slate-400">{t('network.noMatchingDevices')}</div>}
        </div>
      </div>

      {/* Detail Modal */}
      <DetailModal
        isOpen={!!viewTarget}
        onClose={closeDetail}
        title={viewTarget?.deviceName || ''}
        subtitle={viewTarget?.deviceCode}
        icon={<Server className="w-5 h-5 text-blue-600" />}
        fields={[
          { label: t('network.type'), value: deviceTypeLabel(viewTarget?.deviceType) },
          { label: t('network.brandModel'), value: `${viewTarget?.brandName || '--'} ${viewTarget?.model || ''}`.trim() },
          { label: t('network.serial'), value: viewTarget?.serialNumber || '--' },
          { label: 'IP / MAC', value: `${viewTarget?.ipAddress || '--'} / ${viewTarget?.macAddress || '--'}` },
          { label: t('network.location'), value: viewTarget?.location || '--' },
          ...(companySelectorEnabled ? [{ label: t('organization.company'), value: names.company(viewTarget?.companyId) }] : []),
          ...(branchSelectorEnabled ? [{ label: t('organization.site'), value: names.site(viewTarget?.siteId) }] : []),
          { label: t('network.warranty'), value: formatDate(viewTarget?.warrantyUntil) },
          { label: t('asset.status'), value: statusLabel(viewTarget?.status) },
          { label: t('network.vendor'), value: viewTarget?.vendorName || '--', span: true },
          { label: t('asset.notes'), value: viewTarget?.notes || '--', span: true }
        ]}
        onEdit={viewTarget ? () => onEdit(viewTarget) : undefined}
        canEdit={canEdit}
      />
    </div>
  );
};
