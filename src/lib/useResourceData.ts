import { useRef, useState } from 'react';
import { AdminAccount, AdminRole, ArchivedAsset, Company, Credential, Department, DesktopPC, DeskPhone, Laptop, LaptopRentalContract, Monitor, NetworkDevice, Site, SoftwareLicense, SystemSetting, SystemStats, Ticket, TicketDeviceLock, TicketSummary, UserEmployee, Vendor } from '../types';
import { api } from './api';
import { useLanguage } from '../providers/LanguageProvider';
import { hasPermission } from './permissions';

type ResourceDataOptions = {
  showToast: (message: string, type?: 'success' | 'error') => void;
};

type Stats = SystemStats & { recentLogs: any[] };

const emptyStats: Stats = {
  totalLaptops: 0, laptopsInUse: 0, totalPcs: 0, pcsInUse: 0, totalMonitors: 0, monitorsInUse: 0,
  totalUsers: 0, activeUsers: 0, expiringWarrantiesCount: 0, departmentDistribution: [], statusDistribution: [], recentLogs: []
};

export function useResourceData({ showToast }: ResourceDataOptions) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [systemHealth, setSystemHealth] = useState<{ status: string; timestamp: string; db: string } | null>(null);
  const [laptops, setLaptops] = useState<Laptop[]>([]);
  const [rentalContracts, setRentalContracts] = useState<LaptopRentalContract[]>([]);
  const [pcs, setPcs] = useState<DesktopPC[]>([]);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [deskPhones, setDeskPhones] = useState<DeskPhone[]>([]);
  const [users, setUsers] = useState<UserEmployee[]>([]);
  const [networkDevices, setNetworkDevices] = useState<NetworkDevice[]>([]);
  const [licenses, setLicenses] = useState<SoftwareLicense[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [archivedAssets, setArchivedAssets] = useState<ArchivedAsset[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketSummary, setTicketSummary] = useState<TicketSummary | null>(null);
  const [archivedTickets, setArchivedTickets] = useState<any[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccount[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSetting[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [stats, setStats] = useState<Stats>(emptyStats);
  const hasLoadedRef = useRef(false);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const refreshRequestedRef = useRef(false);
  const ticketRefreshPromiseRef = useRef<Promise<void> | null>(null);
  const roleRef = useRef<AdminRole>('admin');

  const applyTicketDeviceLocks = (locks: TicketDeviceLock[]) => {
    const lockByAsset = new Map(locks.map(lock => [`${lock.assetType}:${lock.assetId}`, lock]));
    setLaptops(current => current.map(asset => ({ ...asset, ticketLock: lockByAsset.get(`laptop:${asset.id}`) })));
    setPcs(current => current.map(asset => ({ ...asset, ticketLock: lockByAsset.get(`pc:${asset.id}`) })));
    setMonitors(current => current.map(asset => ({ ...asset, ticketLock: lockByAsset.get(`monitor:${asset.id}`) })));
    setDeskPhones(current => current.map(asset => ({ ...asset, ticketLock: lockByAsset.get(`desk_phone:${asset.id}`) })));
  };

  const refreshTickets = async () => {
    if (roleRef.current === 'user') return;
    if (ticketRefreshPromiseRef.current) return ticketRefreshPromiseRef.current;

    const refreshPromise = Promise.resolve().then(async () => {
      try {
        const [ticketData, summaryData, ticketDeviceLocks] = await Promise.all([
          api.getTickets(),
          api.getTicketSummary(),
          api.getTicketDeviceLocks()
        ]);
        setTickets(ticketData);
        setTicketSummary(summaryData);
        applyTicketDeviceLocks(ticketDeviceLocks);
      } catch (err: any) {
        showToast(`${t('app.toast.loadDataFailed')}: ${err.message}`, 'error');
      } finally {
        if (ticketRefreshPromiseRef.current === refreshPromise) {
          ticketRefreshPromiseRef.current = null;
        }
      }
    });

    ticketRefreshPromiseRef.current = refreshPromise;
    await refreshPromise;
  };

  const refreshAdminAccounts = async () => {
    const accountData = await api.getAdminAccounts();
    setAdminAccounts(accountData);
  };

  const refreshOrganizationData = async () => {
    const [companyData, siteData, departmentData] = await Promise.all([
      api.getCompanies(),
      api.getSites(),
      api.getDepartments()
    ]);
    setCompanies(companyData);
    setSites(siteData);
    setDepartments(departmentData);
  };

  const loadAllData = async (role?: AdminRole) => {
    if (role) roleRef.current = role;
    if (refreshPromiseRef.current) {
      refreshRequestedRef.current = true;
      return refreshPromiseRef.current;
    }

    const refreshPromise = Promise.resolve().then(async () => {
      try {
        do {
          refreshRequestedRef.current = false;
          const currentRole = roleRef.current;
          try {
            if (!hasLoadedRef.current) setLoading(true);
            api.getHealth().then(setSystemHealth).catch(() => setSystemHealth(null));
            const isUser = currentRole === 'user';
            const isSuperAdmin = currentRole === 'super_admin';
            if (isSuperAdmin) {
              void refreshAdminAccounts().catch((err: unknown) => {
                const message = err instanceof Error ? err.message : String(err);
                showToast(`${t('app.toast.loadDataFailed')}: ${message}`, 'error');
              });
            } else {
              setAdminAccounts([]);
            }
            void refreshOrganizationData().catch((err: unknown) => {
              const message = err instanceof Error ? err.message : String(err);
              showToast(`${t('app.toast.loadDataFailed')}: ${message}`, 'error');
            });
            const [lapData, rentalContractData, pcData, monData, phoneData, usrData, networkData, licenseData, vendorData, credentialData, archiveData, statsData, ticketData, ticketSummaryData, archivedTicketData, settingData] = await Promise.all([
              api.getLaptops(), api.getLaptopRentalContracts(), api.getPcs(), api.getMonitors(), api.getDeskPhones(), api.getUsers(),
              isUser ? Promise.resolve([]) : api.getNetworkDevices(),
              isUser ? Promise.resolve([]) : api.getSoftwareLicenses(),
              hasPermission(currentRole, 'view_vendors') ? api.getVendors() : Promise.resolve([]),
              isUser ? Promise.resolve([]) : api.getCredentials(),
              isUser ? Promise.resolve([]) : api.getArchivedAssets(),
              api.getStats(),
              isUser ? Promise.resolve([]) : api.getTickets(),
              isUser ? Promise.resolve(null) : api.getTicketSummary(),
              isUser ? Promise.resolve([]) : api.getArchivedTickets(),
              isSuperAdmin ? api.getSystemSettings() : Promise.resolve([])
            ]);
            setLaptops(lapData); setRentalContracts(rentalContractData); setPcs(pcData); setMonitors(monData); setDeskPhones(phoneData); setUsers(usrData);
            setNetworkDevices(networkData as NetworkDevice[]); setLicenses(licenseData as SoftwareLicense[]); setVendors(vendorData as Vendor[]);
            setCredentials(credentialData as Credential[]); setArchivedAssets(archiveData as ArchivedAsset[]); setStats(statsData);
            setTickets(ticketData as Ticket[]); setTicketSummary(ticketSummaryData as TicketSummary | null); setArchivedTickets(archivedTicketData as any[]);
            setSystemSettings(settingData as SystemSetting[]);
          } catch (err: any) {
            showToast(`${t('app.toast.loadDataFailed')}: ${err.message}`, 'error');
          }
          hasLoadedRef.current = true;
        } while (refreshRequestedRef.current);
      } finally {
        setLoading(false);
        if (refreshPromiseRef.current === refreshPromise) refreshPromiseRef.current = null;
      }
    });

    refreshPromiseRef.current = refreshPromise;
    await refreshPromise;
  };

  return {
    loading, systemHealth, loadAllData, refreshTickets, refreshAdminAccounts, refreshOrganizationData,
    laptops, rentalContracts, pcs, monitors, deskPhones, users, networkDevices, licenses, vendors, credentials,
    archivedAssets, tickets, ticketSummary, archivedTickets, adminAccounts, systemSettings,
    companies, sites, departments, stats, setSystemSettings
  };
}
