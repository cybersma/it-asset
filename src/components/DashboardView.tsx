import React, { useEffect, useState } from 'react';
import { Laptop, HardDrive, Monitor, Phone, Users, Clock, Building2, ArrowUpRight, TrendingUp, ShieldCheck, Network, KeyRound, ChevronRight, CalendarClock } from 'lucide-react';
import { Company, Credential, Department, DeskPhone, DesktopPC, Laptop as LaptopAsset, MailingList, Monitor as MonitorAsset, NetworkDevice, SoftwareLicense, SystemStats, UserEmployee, Vendor } from '../types';
import { api } from '../lib/api';
import { useLanguage } from '../providers/LanguageProvider';
import { useSystemSettings } from '../providers/SystemSettingsProvider';

interface DashboardViewProps {
  stats: SystemStats & { recentLogs: any[] };
  companies: Company[];
  departments: Department[];
  laptops: LaptopAsset[];
  pcs: DesktopPC[];
  monitors: MonitorAsset[];
  deskPhones: DeskPhone[];
  users: UserEmployee[];
  networkDevices: NetworkDevice[];
  licenses?: SoftwareLicense[];
  vendors: Vendor[];
  credentials: Credential[];
  onNavigate: (tab: any) => void;
  onNavigateToDetail: (tab: 'licenses' | 'laptops' | 'pcs' | 'monitors' | 'desk-phones' | 'network', id: string) => void;
  onOpenAi: () => void;
  canAccessTab?: (tab: string) => boolean;
}

const toneStyles: Record<string, { icon: string; bar: string }> = {
  emerald: { icon: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-500' },
  blue: { icon: 'bg-blue-100 text-blue-700', bar: 'bg-blue-500' },
  orange: { icon: 'bg-orange-100 text-orange-700', bar: 'bg-orange-500' },
  violet: { icon: 'bg-violet-100 text-violet-700', bar: 'bg-violet-500' }
};

export const DashboardView: React.FC<DashboardViewProps> = ({ stats, companies, departments: allDepartments, laptops: allLaptops, pcs: allPcs, monitors: allMonitors, deskPhones: allDeskPhones, users: allUsers, networkDevices: allNetworkDevices, licenses = [], vendors: allVendors, credentials: allCredentials, onNavigate, onNavigateToDetail, onOpenAi, canAccessTab = (_tab: string) => true }) => {
  const { t, language } = useLanguage();
  const { defaultFilterCompanyId, setDefaultFilterCompanyId } = useSystemSettings();
  const [selectedCompanyId, setSelectedCompanyId] = useState(defaultFilterCompanyId);
  const [mailingLists, setMailingLists] = useState<MailingList[] | null>(null);
  const [mailingListError, setMailingListError] = useState('');
  const canViewMailing = canAccessTab('mailing');
  const navigateForSelectedCompany = (tab: any) => {
    if (companyId) setDefaultFilterCompanyId(companyId);
    onNavigate(tab);
  };
  const navigateToSelectedCompanyDetail = (tab: 'licenses' | 'laptops' | 'pcs' | 'monitors' | 'desk-phones' | 'network', id: string) => {
    if (companyId) setDefaultFilterCompanyId(companyId);
    onNavigateToDetail(tab, id);
  };
  const number = (value?: number) => (value ?? 0).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US');
  const selectedCompany = companies.find(company => company.id === selectedCompanyId)
    ?? companies.find(company => company.status === 'ACTIVE')
    ?? companies[0];
  const companyId = selectedCompany?.id;
  const laptops: LaptopAsset[] = companyId ? allLaptops.filter(item => item.companyId === companyId) : [];
  const pcs: DesktopPC[] = companyId ? allPcs.filter(item => item.companyId === companyId) : [];
  const monitors: MonitorAsset[] = companyId ? allMonitors.filter(item => item.companyId === companyId) : [];
  const deskPhones: DeskPhone[] = companyId ? allDeskPhones.filter(item => item.companyId === companyId) : [];
  const users: UserEmployee[] = companyId ? allUsers.filter(item => item.companyId === companyId) : [];
  const networkDevices: NetworkDevice[] = companyId ? allNetworkDevices.filter(item => item.companyId === companyId) : [];
  const companyLicenses: SoftwareLicense[] = companyId ? licenses.filter(item => item.companyId === companyId) : [];
  const vendors: Vendor[] = companyId ? allVendors.filter(item => item.companyId === companyId) : [];
  const credentials: Credential[] = companyId ? allCredentials.filter(item => item.companyId === companyId) : [];

  useEffect(() => {
    if (selectedCompanyId && companies.some(company => company.id === selectedCompanyId)) return;
    setSelectedCompanyId(companies.find(company => company.status === 'ACTIVE')?.id ?? companies[0]?.id ?? '');
  }, [companies, selectedCompanyId]);

  useEffect(() => {
    if (!canViewMailing) return;
    let isCurrent = true;
    api.getMailingLists()
      .then(lists => {
        if (isCurrent) setMailingLists(lists);
      })
      .catch(loadError => {
        if (!isCurrent) return;
        setMailingListError(loadError instanceof Error ? loadError.message : t('mailing.error'));
      });
    return () => {
      isCurrent = false;
    };
  }, [canViewMailing, t]);

  const formatDashboardDate = (value: string) => {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    const date = new Date(dateOnly ? `${value}T12:00:00+07:00` : value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  };
  const now = Date.now();
  const activeUsers = users.filter(user => user.status === 'ACTIVE');
  const assets = [...laptops, ...pcs, ...monitors, ...deskPhones];
  const lifecycleAssets = [...assets, ...networkDevices];
  const currentDate = new Date(now);
  const purchaseAgeCounts = [0, 0, 0];
  let assetsWithoutPurchaseDate = 0;
  lifecycleAssets.filter(asset => asset.status !== 'DISPOSED').forEach(asset => {
    const purchaseDate = asset.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(asset.purchaseDate)
      ? new Date(`${asset.purchaseDate}T12:00:00Z`)
      : new Date(asset.purchaseDate);
    if (!asset.purchaseDate || !Number.isFinite(purchaseDate.getTime()) || purchaseDate.getTime() > now) {
      assetsWithoutPurchaseDate += 1;
      return;
    }
    let ageYears = currentDate.getUTCFullYear() - purchaseDate.getUTCFullYear();
    if (currentDate.getUTCMonth() < purchaseDate.getUTCMonth()
      || (currentDate.getUTCMonth() === purchaseDate.getUTCMonth() && currentDate.getUTCDate() < purchaseDate.getUTCDate())) {
      ageYears -= 1;
    }
    if (ageYears < 2) purchaseAgeCounts[0] += 1;
    else if (ageYears < 4) purchaseAgeCounts[1] += 1;
    else purchaseAgeCounts[2] += 1;
  });
  const knownPurchaseDateAssets = purchaseAgeCounts.reduce((sum, count) => sum + count, 0);
  const purchaseAgeRanges = [
    { label: t('dashboard.assetAge.under2Years'), count: purchaseAgeCounts[0], color: 'bg-emerald-500' },
    { label: t('dashboard.assetAge.2To4Years'), count: purchaseAgeCounts[1], color: 'bg-amber-500' },
    { label: t('dashboard.assetAge.over4Years'), count: purchaseAgeCounts[2], color: 'bg-rose-500' }
  ];
  const rentalIsActive = (laptop: LaptopAsset) => laptop.ownershipType === 'RENTED'
    && laptop.status !== 'DISPOSED'
    && (!laptop.rentalEndDate || new Date(laptop.rentalEndDate) >= new Date(now));
  const activeLicenses = companyLicenses.filter(license => {
    const status = license.status.toUpperCase();
    return status !== 'CANCELLED' && status !== 'EXPIRED'
      && (!license.expirationDate || new Date(license.expirationDate) >= new Date(now));
  });
  const licenseSeatItems = activeLicenses
    .map(license => {
      const total = Math.max(0, Number(license.seatsTotal) || 0);
      const used = Math.max(0, Number(license.seatsUsed) || 0);
      return { license, total, used, available: Math.max(0, total - used) };
    })
    .filter(item => item.total > 0)
    .sort((first, second) => second.available - first.available);
  const licenseSeatTotals = licenseSeatItems.reduce((totals, item) => ({
    total: totals.total + item.total,
    used: totals.used + item.used,
    available: totals.available + item.available
  }), { total: 0, used: 0, available: 0 });
  const seatUtilization = licenseSeatTotals.total
    ? Math.min(100, Math.round((licenseSeatTotals.used / licenseSeatTotals.total) * 100))
    : 0;
  const hasAdminCosts = laptops.some(laptop => !['IN_STOCK', 'MAINTENANCE'].includes(laptop.status)
      && !laptop.department
      && rentalIsActive(laptop))
    || activeLicenses.some(license => !license.assignedTo);
  const administrationDepartmentName = 'Administration';
  const commonDepartmentName = 'Common';
  const hasCommonLaptopCosts = laptops.some(laptop => ['IN_STOCK', 'MAINTENANCE'].includes(laptop.status) && rentalIsActive(laptop));
  const departmentNames = new Set([
    ...allDepartments.filter(department => department.companyId === companyId).map(department => department.name),
    ...users.map(user => user.department).filter(Boolean),
    ...assets.map(asset => asset.department).filter(Boolean)
  ]);
  if (hasAdminCosts) departmentNames.add(administrationDepartmentName);
  if (hasCommonLaptopCosts) departmentNames.add(commonDepartmentName);
  const departmentDistribution: SystemStats['departmentDistribution'] = [...departmentNames].map(department => {
    const assignedIds = (license: SoftwareLicense) => String(license.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
    const licenseCosts = activeLicenses.reduce((costs, license) => {
      const ids = assignedIds(license);
      const matchingUsers = users.filter(user => ids.includes(user.employeeId) && user.department === department);
      const peopleCount = matchingUsers.length || (!ids.length && department === administrationDepartmentName ? 1 : 0);
      if (!peopleCount) return costs;
      const unitPrice = Number(license.unitPrice || 0);
      const quantity = Number(license.quantity || license.seatsTotal || 1);
      const totalCost = license.pricingModel && license.pricingModel !== 'TOTAL_PACKAGE' && unitPrice
        ? unitPrice * quantity
        : Number(license.price || 0);
      const assignedCost = license.pricingModel === 'PER_USER' || license.pricingModel === 'PER_UNIT'
        ? unitPrice
        : Number(license.seatsTotal || 0) > 0 ? totalCost / Number(license.seatsTotal) : 0;
      const totalAssignedCost = assignedCost * peopleCount;
      const cycle = license.licenseType === 'PERPETUAL' ? 'ONE_TIME' : (license.billingCycle || 'ONE_TIME');
      if (cycle === 'MONTHLY') costs.monthly += totalAssignedCost;
      else if (cycle === 'ANNUAL') costs.monthly += totalAssignedCost / 12;
      else costs.oneTime += totalAssignedCost;
      return costs;
    }, { monthly: 0, oneTime: 0 });
    return {
      department,
      laptopCount: laptops.filter(laptop => (['IN_STOCK', 'MAINTENANCE'].includes(laptop.status) ? commonDepartmentName : laptop.department) === department).length,
      pcCount: pcs.filter(pc => pc.department === department).length,
      monitorCount: monitors.filter(monitor => monitor.department === department).length,
      deskPhoneCount: deskPhones.filter(phone => phone.department === department).length,
      userCount: activeUsers.filter(user => user.department === department).length,
      monthlyRentalCost: laptops.filter(laptop => (['IN_STOCK', 'MAINTENANCE'].includes(laptop.status)
        ? commonDepartmentName
        : laptop.department || administrationDepartmentName) === department
        && rentalIsActive(laptop)).reduce((sum, laptop) => sum + Number(laptop.monthlyRentalCost || 0), 0),
      monthlyLicenseCost: licenseCosts.monthly,
      oneTimeLicenseCost: licenseCosts.oneTime
    };
  });
  const recordCompanies = new Map<string, string>();
  const registerRecords = (tables: string[], records: Array<{ id: string; companyId?: string }>) => {
    records.forEach(record => {
      const recordCompanyId = record.companyId;
      if (recordCompanyId) tables.forEach(table => recordCompanies.set(`${table}:${record.id}`, recordCompanyId));
    });
  };
  registerRecords(['laptops'], laptops);
  registerRecords(['pcs', 'desktop_pcs'], pcs);
  registerRecords(['monitors'], monitors);
  registerRecords(['desk_phones'], deskPhones);
  registerRecords(['users'], users);
  registerRecords(['network_devices'], networkDevices);
  registerRecords(['licenses', 'software_licenses'], companyLicenses);
  registerRecords(['vendors', 'third_party_vendors'], vendors);
  registerRecords(['credentials', 'password_credentials'], credentials);
  const recentLogs = (stats.recentLogs ?? [])
    .filter(log => log.recordId && recordCompanies.get(`${log.tableName}:${log.recordId}`) === companyId)
    .slice(0, 5);

  const resolveGuidesUrl = () => {
    if (typeof window === 'undefined') return 'https://cybersma.org/blog#it-asset-deploy-sso';
    const host = window.location.hostname.toLowerCase();
    const match = host.match(/^asset-[a-z0-9-]+?\.(.+)$/);
    if (match) return `${window.location.protocol}//${match[1]}/blog#it-asset-deploy-sso`;
    return 'https://cybersma.org/blog#it-asset-deploy-sso';
  };

  if (!selectedCompany) {
    const canOpenSettings = canAccessTab('settings');
    return (
      <div className="min-h-full space-y-5 pb-8">
        <section className="relative overflow-hidden rounded-2xl border border-[#F3C08E]/70 dark:border-[#F6821F]/30 bg-gradient-to-br from-white via-[#FFFBF7] to-[#FFF2E2] dark:from-slate-900 dark:via-[#1E293B] dark:to-slate-900 p-6 text-[#202124] dark:text-slate-100 shadow-sm md:p-8">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full border-[32px] border-[#F6821F]/10" />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0E2] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#B85B00] ring-1 ring-[#F6821F]/25">
              <Building2 className="h-3.5 w-3.5 text-[#F6821F]" />
              {t('dashboard.onboarding.eyebrow')}
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#202124] md:text-3xl">
              {t('dashboard.onboarding.title')}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {t('dashboard.onboarding.subtitle')}
            </p>
          </div>
          <div className="relative mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-sm font-bold text-[#202124]">{t('dashboard.onboarding.step1.title')}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t('dashboard.onboarding.step1.desc')}</p>
              </div>
              {canOpenSettings && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F6821F] px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#D96812]"
                >
                  {t('dashboard.onboarding.step1.cta')}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-sm font-bold text-[#202124]">{t('dashboard.onboarding.step2.title')}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t('dashboard.onboarding.step2.desc')}</p>
              </div>
              {canOpenSettings && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F3C08E] bg-[#FFF7EF] px-3.5 py-2 text-xs font-bold text-[#B85B00] transition hover:bg-[#FFF0E2]"
                >
                  {t('dashboard.onboarding.step2.cta')}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-sm font-bold text-[#202124]">{t('dashboard.onboarding.step3.title')}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t('dashboard.onboarding.step3.desc')}</p>
              </div>
              <a
                href={resolveGuidesUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-[#202124] transition hover:border-[#F6821F] hover:text-[#B85B00]"
              >
                {t('dashboard.onboarding.step3.cta')}
                <ArrowUpRight className="h-3.5 w-3.5 text-[#F6821F]" />
              </a>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const statusDetail = (list: { status?: string }[]) => {
    const count = (status: string) => list.filter(item => item.status === status).length;
    return [
      `${number(count('IN_USE'))} ${t('status.IN_USE')}`,
      count('IN_STOCK') ? `${number(count('IN_STOCK'))} ${t('status.IN_STOCK')}` : '',
      count('BROKEN') ? `${number(count('BROKEN'))} ${t('status.BROKEN')}` : ''
    ].filter(Boolean).join(' · ');
  };
  const cards = [
    { label: t('nav.users'), value: activeUsers.length, detail: t('dashboard.employeeProfiles'), tab: 'users', icon: Users, tone: 'emerald' },
    { label: t('nav.laptops'), value: laptops.length, detail: statusDetail(laptops), tab: 'laptops', icon: Laptop, tone: 'blue' },
    { label: t('nav.pcs'), value: pcs.length, detail: statusDetail(pcs), tab: 'pcs', icon: HardDrive, tone: 'orange' },
    { label: t('nav.monitors'), value: monitors.length, detail: statusDetail(monitors), tab: 'monitors', icon: Monitor, tone: 'violet' },
    { label: t('nav.deskPhones'), value: deskPhones.length, detail: statusDetail(deskPhones), tab: 'desk-phones', icon: Phone, tone: 'violet' }
  ];
  const visibleCards = cards.filter(card => canAccessTab(card.tab));
  const totalAssets = assets.length;
  const inUseAssets = assets.filter(asset => asset.status === 'IN_USE').length;
  const utilization = totalAssets ? Math.round((inUseAssets / totalAssets) * 100) : 0;
  const departmentAssetCount = (department: typeof departmentDistribution[number]) =>
    department.laptopCount + department.pcCount + department.monitorCount + (department.deskPhoneCount || 0);
  const departments = [...departmentDistribution].sort((a, b) => departmentAssetCount(b) - departmentAssetCount(a));
  const departmentRows = departments.filter(department => departmentAssetCount(department) > 0 || department.userCount > 0 || department.monthlyRentalCost > 0 || department.monthlyLicenseCost > 0 || department.oneTimeLicenseCost > 0);
  const monthlyLaptopCost = departmentDistribution.reduce((sum, department) => sum + department.monthlyRentalCost, 0);
  const monthlyServiceCost = departmentDistribution.reduce((sum, department) => sum + department.monthlyLicenseCost, 0);
  const companyMailingCount = mailingLists?.filter(list => list.companyId === companyId).length ?? null;
  const expiringLicenseItems = companyLicenses
    .filter(license => {
      const expirationTime = new Date(license.expirationDate).getTime();
      return Number.isFinite(expirationTime) && expirationTime >= now && expirationTime <= now + 30 * 24 * 60 * 60 * 1000;
    })
    .sort((first, second) => new Date(first.expirationDate).getTime() - new Date(second.expirationDate).getTime());
  const formatLicenseExpiration = (license: SoftwareLicense) => formatDashboardDate(license.expirationDate);
  const companyAssetIds = new Set([...assets, ...networkDevices].map(asset => asset.id));
  const abnormalAssetAlerts = (stats.abnormalAssetAlerts ?? []).filter(alert => companyAssetIds.has(alert.id));
  const assetStatusLabel = (status: string) => ({
    MAINTENANCE: t('status.MAINTENANCE'),
    BROKEN: t('status.BROKEN'),
    DISPOSED: t('status.DISPOSED')
  }[status] || status);
  const assetAlerts = [
    ...expiringLicenseItems.map(license => ({
      label: `License ${license.softwareName} - ${formatLicenseExpiration(license)}`,
      detail: t('dashboard.openLicenseList'),
      count: 1,
      tone: 'text-rose-700 hover:text-rose-900',
      visible: canAccessTab('licenses'),
      onClick: () => navigateToSelectedCompanyDetail('licenses', license.id)
    })),
    ...abnormalAssetAlerts.map(alert => ({
      label: `${alert.label}: ${assetStatusLabel(alert.status)}`,
      detail: t('dashboard.repairFollowup'),
      count: 1,
      tone: 'text-[#B85B00] hover:text-[#7C3A00]',
      visible: true,
      onClick: () => navigateToSelectedCompanyDetail(alert.tab, alert.id)
    }))
  ].filter(alert => alert.visible && alert.count > 0);
  return (
    <div className="min-h-full space-y-5 pb-8">
      <section className="relative overflow-hidden rounded-2xl border border-[#F3C08E]/70 dark:border-[#F6821F]/30 bg-gradient-to-br from-white via-[#FFFBF7] to-[#FFF2E2] dark:from-slate-900 dark:via-[#1E293B] dark:to-slate-900 px-6 py-6 text-[#202124] dark:text-slate-100 shadow-sm md:px-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full border-[32px] border-[#F6821F]/10" />
        <div className="pointer-events-none absolute bottom-[-90px] right-32 h-48 w-48 rounded-full bg-[#F6821F]/10 blur-2xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div><h1 className="text-2xl font-bold tracking-tight text-[#202124] md:text-3xl">{t('dashboard.title')}</h1><p className="mt-2 max-w-xl text-sm text-slate-600">{t('dashboard.description')}</p>{assetAlerts.length > 0 && <div className="mt-3 max-h-32 space-y-1 overflow-y-auto border-t border-[#F3C08E]/50 pt-2.5">{assetAlerts.slice(0, 12).map((alert, index) => <button key={`${alert.label}-${index}`} onClick={alert.onClick} className={`block max-w-full truncate text-left text-xs font-semibold transition ${alert.tone}`}>{alert.label}</button>)}</div>}</div>
          <div className="relative flex flex-wrap items-center gap-2 self-start md:self-auto">
            {companies.length > 1 && <div role="group" aria-label={t('dashboard.company')} className="inline-flex rounded-lg border border-[#F3C08E]/80 bg-white/90 p-1 shadow-2xs">
              {companies.map(company => <button key={company.id} type="button" aria-pressed={company.id === selectedCompany.id} title={company.name} onClick={() => { setSelectedCompanyId(company.id); setDefaultFilterCompanyId(company.id); }} className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F6821F] ${company.id === selectedCompany.id ? 'bg-[#F6821F] text-white shadow-2xs' : 'text-slate-600 hover:bg-[#FFF0E2] hover:text-[#B85B00]'}`}>{company.code || company.shortName}</button>)}
            </div>}
            {canAccessTab('mcp_api') && <button onClick={onOpenAi} className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#F3C08E] bg-white px-4 py-2.5 text-xs font-bold text-[#202124] shadow-2xs transition hover:border-[#F6821F] hover:bg-[#FFF7EF] hover:text-[#B85B00]">{t('dashboard.openAgent')} <ArrowUpRight className="h-4 w-4 text-[#F6821F]" /></button>}
          </div>
        </div>
        <div className="relative mt-7 grid grid-cols-2 gap-4 border-t border-[#F3C08E]/50 pt-5 md:grid-cols-4"><div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('dashboard.totalAssets')}</div><div className="mt-1 text-xl font-bold text-[#202124]">{number(totalAssets)}</div></div><div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('dashboard.inUse')}</div><div className="mt-1 text-xl font-bold text-[#B85B00]">{number(inUseAssets)}</div></div><div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('dashboard.utilization')}</div><div className="mt-1 text-xl font-bold text-[#202124]">{utilization}%</div></div><div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('dashboard.departments')}</div><div className="mt-1 text-xl font-bold text-[#202124]">{number(departments.length)}</div></div></div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {visibleCards.map(card => {
          const Icon = card.icon;
          const tone = toneStyles[card.tone];
          const isPeopleCard = card.tab === 'users';
          const used = card.tab === 'laptops'
            ? laptops.filter(laptop => laptop.status === 'IN_USE').length
            : card.tab === 'pcs'
              ? pcs.filter(pc => pc.status === 'IN_USE').length
              : card.tab === 'monitors'
                ? monitors.filter(monitor => monitor.status === 'IN_USE').length
                : deskPhones.filter(phone => phone.status === 'IN_USE').length;
          const ratio = card.value ? Math.min(100, Math.round((used / card.value) * 100)) : 0;
          return (
            <button key={card.tab} onClick={() => navigateForSelectedCompany(card.tab)} className="group rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md">
              <div className="flex items-start justify-between">
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone.icon}`}><Icon className="h-4 w-4" /></span>
                <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-600" />
              </div>
              <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-slate-400">{card.label}</div>
              <div className="mt-1 flex items-end justify-between">
                <span className="text-2xl font-bold tracking-tight text-slate-900">{number(card.value)}</span>
                {!isPeopleCard && <span className="text-[11px] font-semibold text-slate-500">{ratio}%</span>}
              </div>
              {!isPeopleCard && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${ratio}%` }} /></div>}
              <div className="mt-2 text-xs text-slate-500">{card.detail}</div>
            </button>
          );
        })}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: t('dashboard.inventory'), value: assets.filter(asset => asset.status === 'IN_STOCK').length, text: 'text-blue-700', bg: 'bg-blue-50' },
          { label: t('status.BROKEN'), value: assets.filter(asset => asset.status === 'BROKEN').length, text: 'text-rose-700', bg: 'bg-rose-50' },
          ...(canViewMailing ? [{
            label: t('nav.mailing'),
            value: companyMailingCount,
            tab: 'mailing',
            text: 'text-cyan-700',
            bg: 'bg-cyan-50'
          }] : []),
          { label: t('dashboard.serviceMonthlyCost'), value: monthlyServiceCost, tab: 'licenses', text: 'text-indigo-700', bg: 'bg-indigo-50' },
          { label: t('dashboard.laptopMonthlyCost'), value: monthlyLaptopCost, tab: 'laptops', text: 'text-emerald-700', bg: 'bg-emerald-50' }
        ].map(card => {
          const content = <>
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{card.label}</div>
            <div className={`mt-2 inline-flex rounded-lg px-2.5 py-1 text-xl font-bold ${card.bg} ${card.text}`}>{card.value === null ? '—' : number(card.value)}</div>
            {card.tab === 'mailing' && mailingListError && <div className="mt-1 text-xs text-rose-600">{mailingListError}</div>}
          </>;
          return card.tab
            ? <button key={card.label} onClick={() => navigateForSelectedCompany(card.tab)} className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-slate-300 hover:shadow-md">{content}</button>
            : <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm">{content}</div>;
        })}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><KeyRound className="h-4 w-4 text-indigo-600" /> {t('dashboard.licenseSeatUsage')}</div>
              <p className="mt-1 text-xs text-slate-500">{t('dashboard.licenseSeatSummary')}</p>
            </div>
            {canAccessTab('licenses') && <button onClick={() => navigateForSelectedCompany('licenses')} className="shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-800">{t('dashboard.viewDetails')}</button>}
          </div>
          {licenseSeatTotals.total > 0 ? (
            <>
              <div className="mt-5 grid grid-cols-3 gap-2">
                {[
                  { label: t('dashboard.totalSeats'), value: licenseSeatTotals.total },
                  { label: t('dashboard.usedSeats'), value: licenseSeatTotals.used },
                  { label: t('dashboard.availableSeats'), value: licenseSeatTotals.available }
                ].map(item => <div key={item.label} className="rounded-lg bg-slate-50 px-3 py-2.5"><div className="text-[10px] font-medium text-slate-500">{item.label}</div><div className="mt-1 text-lg font-bold text-slate-900">{number(item.value)}</div></div>)}
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500"><span>{t('dashboard.seatUtilization')}</span><span className="font-semibold text-slate-700">{seatUtilization}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-[width]" style={{ width: `${seatUtilization}%` }} /></div>
              </div>
              {licenseSeatItems.some(item => item.available > 0) && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">{t('dashboard.mostAvailableSeats')}</div>
                  <div className="space-y-1">
                    {licenseSeatItems.filter(item => item.available > 0).slice(0, 3).map(item => (
                      <div key={item.license.id} className="flex items-center justify-between gap-3 py-1">
                        {canAccessTab('licenses')
                          ? <button onClick={() => navigateToSelectedCompanyDetail('licenses', item.license.id)} className="min-w-0 truncate text-left text-xs font-medium text-slate-700 hover:text-blue-700">{item.license.softwareName}</button>
                          : <span className="min-w-0 truncate text-xs font-medium text-slate-700">{item.license.softwareName}</span>}
                        <span className="shrink-0 text-[11px] font-semibold text-indigo-700">{number(item.available)} / {number(item.total)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : <div className="py-8 text-center text-sm text-slate-400">{t('dashboard.noLicenseSeatData')}</div>}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><CalendarClock className="h-4 w-4 text-cyan-600" /> {t('dashboard.assetLifecycle')}</div>
              <p className="mt-1 text-xs text-slate-500">{t('dashboard.assetLifecycleSummary')}</p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">{number(knownPurchaseDateAssets)} {t('dashboard.devices')}</span>
          </div>
          {knownPurchaseDateAssets > 0 ? (
            <div className="mt-5 space-y-4">
              {purchaseAgeRanges.map(range => {
                const width = (range.count / knownPurchaseDateAssets) * 100;
                return <div key={range.label}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-slate-600">{range.label}</span>
                    <span className="font-semibold text-slate-800">{number(range.count)} <span className="font-normal text-slate-400">({Math.round(width)}%)</span></span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${range.color}`} style={{ width: `${width}%` }} /></div>
                </div>;
              })}
            </div>
          ) : <div className="py-8 text-center text-sm text-slate-400">{t('dashboard.noAssetAgeData')}</div>}
          {assetsWithoutPurchaseDate > 0 && <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400">{t('dashboard.assetsMissingPurchaseDate').replace('{count}', number(assetsWithoutPurchaseDate))}</p>}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2 text-sm font-bold text-[#202124]"><TrendingUp className="h-4 w-4 text-[#F6821F]" /> {t('dashboard.departmentAllocation')}</div><p className="mt-1 text-xs text-slate-500">{t('dashboard.departmentSummary')}</p></div>{canAccessTab('users') && <button onClick={() => navigateForSelectedCompany('users')} className="text-xs font-semibold text-[#B85B00] hover:text-[#F6821F]">{t('dashboard.viewDetails')}</button>}</div><div className="mt-5 space-y-4">{departmentRows.map((department, index) => { const total = departmentAssetCount(department); const max = Math.max(1, ...departmentRows.map(departmentAssetCount)); return <div key={`${department.department}-${index}`}><div className="mb-2 flex items-start justify-between gap-3 text-xs"><span className="pt-1 font-semibold text-slate-700">{department.department}</span><span className="flex max-w-[68%] flex-wrap justify-end gap-x-2 gap-y-1 text-right text-slate-500"><span>{total} {t('dashboard.devices')} <span className="text-slate-300">/</span> {department.userCount} {t('dashboard.people')}</span>{department.monthlyLicenseCost > 0 && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-blue-700">{t('dashboard.serviceLicense')}: {number(Math.round(department.monthlyLicenseCost))} VND/{language === 'vi' ? 'tháng' : 'month'}</span>}{department.oneTimeLicenseCost > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">{t('dashboard.oneTimeLicense')}: {number(department.oneTimeLicenseCost)} VND</span>}{department.monthlyRentalCost > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{t('dashboard.laptopRental')}: {number(department.monthlyRentalCost)} VND/{language === 'vi' ? 'tháng' : 'month'}</span>}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-[#F6821F] to-[#FB923C]" style={{ width: `${Math.max(5, (total / max) * 100)}%` }} /></div></div>; })}{!departmentRows.length && <div className="py-8 text-center text-sm text-slate-400">{t('dashboard.noDepartmentData')}</div>}</div></div>
      </section>

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><div className="text-sm font-bold text-slate-900">{t('dashboard.systemCatalog')}</div><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('dashboard.quickAccess')}</span></div><div className="mt-4 grid grid-cols-2 gap-2">{([['network', t('nav.network'), networkDevices.length, Network], ['licenses', t('nav.licenses'), companyLicenses.length, ShieldCheck], ['vendors', t('nav.vendors'), vendors.length, Building2], ['credentials', t('dashboard.credentials'), credentials.length, KeyRound]] as any[]).filter(([tab]) => canAccessTab(tab)).map(([tab, label, value, Icon]) => <button key={tab} onClick={() => navigateForSelectedCompany(tab)} className="flex items-center gap-3 rounded-lg border border-slate-100 p-3 text-left transition hover:border-blue-200 hover:bg-blue-50/50"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Icon className="h-4 w-4" /></span><span className="min-w-0"><span className="block truncate text-[11px] text-slate-500">{label}</span><strong className="text-lg text-slate-900">{number(value)}</strong></span></button>)}</div></div>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Clock className="h-4 w-4 text-slate-500" /> {t('dashboard.recentActivity')}</div><span className="text-xs text-slate-400">{number(recentLogs.length)} {t('dashboard.actions')}</span></div><div className="divide-y divide-slate-100">{recentLogs.length > 0 ? recentLogs.map((log: any, index: number) => <div key={index} className="flex items-center gap-3 px-5 py-3"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${log.action === 'DELETE' ? 'bg-rose-50 text-rose-600' : log.action === 'CREATE' ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>{log.action?.slice(0, 1) || 'A'}</span><div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold text-slate-700">{log.details}</div><div className="mt-0.5 text-[10px] text-slate-400">{log.performedBy} · {new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(log.timestamp))}</div></div><ArrowUpRight className="h-3.5 w-3.5 text-slate-300" /></div>) : <div className="py-10 text-center text-sm text-slate-400">{t('dashboard.noActivity')}</div>}</div></div>
      </section>
    </div>
  );
};