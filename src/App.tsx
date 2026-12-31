import React, { lazy, Suspense, useState, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { DemoBanner } from './components/DemoBanner';
import { LoginView } from './components/LoginView';
import { FirstPasswordChangeView } from './components/FirstPasswordChangeView';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { TicketsView } from './components/TicketsView';
import { useTicketActions } from './features/tickets/useTicketActions';
import { useAssetActions } from './features/assets/useAssetActions';
import { useUserActions } from './features/users/useUserActions';
import { Laptop, DesktopPC, Monitor, DeskPhone, UserEmployee, SystemStats, NetworkDevice, SoftwareLicense, Vendor, Credential, ArchivedAsset, Ticket, TicketSummary, AdminAccount, SystemSetting, AdminRole, Company, Site, Department } from './types';
import { api, ApiError } from './lib/api';
import { hasPermission } from './lib/permissions';
import { getCurrentUserName } from './lib/currentUser';
import { useAutoHideScrollbar } from './lib/useAutoHideScrollbar';
import { useNavigation } from './lib/useNavigation';
import { useModalState } from './lib/useModalState';
import { useResourceData } from './lib/useResourceData';
import { useAuth } from './providers/AuthProvider';
import { useLanguage } from './providers/LanguageProvider';
import { SystemSettingsProvider } from './providers/SystemSettingsProvider';
import { RefreshCw, CheckCircle2, AlertCircle, Menu } from 'lucide-react';

const DashboardView = lazy(() => import('./components/DashboardView').then(module => ({ default: module.DashboardView })));
const LaptopsView = lazy(() => import('./components/LaptopsView').then(module => ({ default: module.LaptopsView })));
const PCsView = lazy(() => import('./components/PCsView').then(module => ({ default: module.PCsView })));
const MonitorsView = lazy(() => import('./components/MonitorsView').then(module => ({ default: module.MonitorsView })));
const DeskPhonesView = lazy(() => import('./components/DeskPhonesView').then(module => ({ default: module.DeskPhonesView })));
const SeatMapView = lazy(() => import('./components/SeatMapView').then(module => ({ default: module.SeatMapView })));
const UsersView = lazy(() => import('./components/UsersView').then(module => ({ default: module.UsersView })));
const MailingListsView = lazy(() => import('./components/MailingListsView').then(module => ({ default: module.MailingListsView })));
const McpApiHubView = lazy(() => import('./components/McpApiHubView').then(module => ({ default: module.McpApiHubView })));
const NetworkDevicesView = lazy(() => import('./components/NetworkDevicesView').then(module => ({ default: module.NetworkDevicesView })));
const LicensesView = lazy(() => import('./components/LicensesView').then(module => ({ default: module.LicensesView })));
const VendorsView = lazy(() => import('./components/VendorsView').then(module => ({ default: module.VendorsView })));
const CredentialsView = lazy(() => import('./components/CredentialsView').then(module => ({ default: module.CredentialsView })));
const ArchiveView = lazy(() => import('./components/ArchiveView').then(module => ({ default: module.ArchiveView })));
const SettingsView = lazy(() => import('./components/SettingsView').then(module => ({ default: module.SettingsView })));
const LaptopModal = lazy(() => import('./features/assets/components/LaptopModal').then(module => ({ default: module.LaptopModal })));
const PcModal = lazy(() => import('./features/assets/components/PcModal').then(module => ({ default: module.PcModal })));
const MonitorModal = lazy(() => import('./features/assets/components/MonitorModal').then(module => ({ default: module.MonitorModal })));
const DeskPhoneModal = lazy(() => import('./features/assets/components/DeskPhoneModal').then(module => ({ default: module.DeskPhoneModal })));
const UserModal = lazy(() => import('./features/assets/components/UserModal').then(module => ({ default: module.UserModal })));
const ResourceModal = lazy(() => import('./features/assets/components/AssetModals').then(module => ({ default: module.ResourceModal })));
const HandoverModal = lazy(() => import('./features/assets/components/AssetModals').then(module => ({ default: module.HandoverModal })));
const ReturnModal = lazy(() => import('./features/assets/components/AssetModals').then(module => ({ default: module.ReturnModal })));
const HandoverDocModal = lazy(() => import('./features/assets/components/HandoverDocModal').then(module => ({ default: module.HandoverDocModal })));
const TicketDetailModal = lazy(() => import('./features/tickets/components/TicketModals').then(module => ({ default: module.TicketDetailModal })));
const TicketCreateModal = lazy(() => import('./features/tickets/components/TicketModals').then(module => ({ default: module.TicketCreateModal })));
const AgentTicketModal = lazy(() => import('./features/tickets/components/AgentTicketModal').then(module => ({ default: module.AgentTicketModal })));
const ReasonModal = lazy(() => import('./components/ReasonModal').then(module => ({ default: module.ReasonModal })));
const ConfirmModal = lazy(() => import('./components/ConfirmModal').then(module => ({ default: module.ConfirmModal })));

export default function App() {
  const { t } = useLanguage();
  const mainScrollRef = useAutoHideScrollbar<HTMLElement>();
  const { account: loggedInAccount, role: currentRole, authMode, checking: authChecking, changePassword, updateDefaultCompany, logout, login } = useAuth();
  const {
    activeTab,
    ticketId,
    aiSessionId,
    detailId,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    canOpenTab,
    navigateToTab,
    replaceToTab,
    navigateToTicket,
    navigateToChatSession,
    navigateToDetail
  } = useNavigation(currentRole);
  const {
    isLaptopModalOpen, setIsLaptopModalOpen, editingLaptop, setEditingLaptop,
    isPcModalOpen, setIsPcModalOpen, editingPc, setEditingPc,
    isMonitorModalOpen, setIsMonitorModalOpen, editingMonitor, setEditingMonitor,
    isDeskPhoneModalOpen, setIsDeskPhoneModalOpen, editingDeskPhone, setEditingDeskPhone,
    isUserModalOpen, setIsUserModalOpen, editingUser, setEditingUser,
    resourceModal, setResourceModal, editingResource, setEditingResource,
    handoverAsset, setHandoverAsset, handoverAssetType, setHandoverAssetType,
    returnAsset, setReturnAsset, returnAssetType, setReturnAssetType,
    docAsset, setDocAsset, archiveModal, setArchiveModal,
    confirmModal, setConfirmModal, toast, setToast
  } = useModalState();
  const [returnAssetsRequestId, setReturnAssetsRequestId] = useState<string | null>(null);
  const [offboardRequestId, setOffboardRequestId] = useState<string | null>(null);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [monitorCreateCompanyId, setMonitorCreateCompanyId] = useState('');
  const [assetCreateCompanyId, setAssetCreateCompanyId] = useState('');

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };
  const {
    loading, loadAllData, refreshOrganizationData, laptops, rentalContracts, pcs, monitors, deskPhones, users, networkDevices, licenses,
    vendors, credentials, archivedAssets, tickets, ticketSummary, archivedTickets, adminAccounts,
    systemSettings, companies, sites, departments, stats, setSystemSettings, refreshTickets
  } = useResourceData({ showToast });

  const {
    ticketDetail,
    closeTicketDetail,
    isTicketCreateOpen,
    isAgentTicketOpen,
    setTicketDetail,
    setIsTicketCreateOpen,
    setIsAgentTicketOpen,
    loadTicketDetail,
    handleCreateTicket,
    handleCreateAgentTicket,
    handleApproveTicket,
    handleRunTicket,
    handleVerifyMailbox,
    handleArchiveTicket,
    handleUpdateTicket,
    handleTaskDone,
    handleUpdateTaskParams,
    handleAddTask,
    handleDeleteTask,
    handleRestoreArchivedTicket,
    handlePermanentDeleteArchivedTicket
  } = useTicketActions({
    loadAllData,
    showToast,
    getCreatedBy: () => getCurrentUserName(currentRole, adminAccounts, loggedInAccount),
    setConfirmModal,
    onTicketArchived: () => replaceToTab('tickets')
  });

  const {
    handleSaveLaptop,
    handleDeleteLaptop,
    handleSavePc,
    handleDeletePc,
    handleSaveMonitor,
    handleDeleteMonitor,
    handleSaveDeskPhone,
    handleDeleteDeskPhone,
    saveResource,
    deleteResource,
    handleRestoreArchived,
    handlePermanentDeleteArchived,
    handleConfirmHandover,
    handleConfirmReturn,
    handleReturnLicense
  } = useAssetActions({
    loadAllData,
    showToast,
    setConfirmModal,
    editingLaptop,
    setIsLaptopModalOpen,
    setEditingLaptop,
    editingPc,
    setIsPcModalOpen,
    setEditingPc,
    editingMonitor,
    setIsMonitorModalOpen,
    setEditingMonitor,
    editingDeskPhone,
    setIsDeskPhoneModalOpen,
    setEditingDeskPhone,
    resourceModal,
    editingResource,
    setResourceModal,
    setEditingResource,
    handoverAsset,
    handoverAssetType,
    setHandoverAsset,
    returnAsset,
    returnAssetType,
    setReturnAsset,
    licenses
  });

  const {
    handleSaveUser,
    handleDeleteUser,
    handleRestoreUser,
    handlePermanentDeleteUser,
    handleToggleUserStatus,
    handleReturnUserAssets
  } = useUserActions({
    loadAllData,
    showToast,
    getCreatedBy: () => getCurrentUserName(currentRole, adminAccounts, loggedInAccount),
    setConfirmModal,
    editingUser,
    setIsUserModalOpen,
    setEditingUser,
    users,
    laptops,
    pcs,
    monitors,
    deskPhones,
    licenses
  });

  const copyToClipboard = async (value: string) => {
    if (!value) return;
    await navigator.clipboard?.writeText(value);
    showToast(t('app.toast.copied'));
  };

  const createLaptopRentalContract = async (data: Parameters<typeof api.createLaptopRentalContract>[0]) => {
    await api.createLaptopRentalContract(data);
    await loadAllData();
    showToast(t('rentalContract.created'));
  };

  const updateLaptopRentalContract = async (id: string, data: Parameters<typeof api.updateLaptopRentalContract>[1]) => {
    await api.updateLaptopRentalContract(id, data);
    await loadAllData();
    showToast(t('rentalContract.updated'));
  };

  useEffect(() => {
    if (!authChecking && loggedInAccount) loadAllData(loggedInAccount.role);
  }, [authChecking]);

  useEffect(() => {
    if (authMode === 'sso' && !authChecking && !loggedInAccount && !window.location.hash.includes('sso_token') && localStorage.getItem('it_asset_sso_logged_out') !== '1') {
      window.location.replace('/__asset_access');
    }
  }, [authMode, authChecking, loggedInAccount]);

  useEffect(() => {
    if (!loggedInAccount || !ticketId) {
      setTicketDetail(null);
      return;
    }
    let isCurrentRoute = true;
    void loadTicketDetail(ticketId).then(detail => {
      if (isCurrentRoute && !detail) replaceToTab('tickets');
    });
    return () => {
      isCurrentRoute = false;
    };
  }, [ticketId, loggedInAccount?.id, replaceToTab]);

  // ===== AUTH HANDLERS =====
  const handleLogout = async () => {
    await logout();
    showToast(t('app.toast.signedOut'));
  };

  // ===== SETTINGS & ADMIN ACCOUNTS =====
  const handleSaveAdminAccount = async (data: Partial<AdminAccount>, id?: string) => {
    // Chỉ gửi các trường hợp lệ (bỏ id, lastLogin, createdAt, updatedAt...)
    const payload: any = {
      username: data.username,
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      role: data.role,
      companyId: data.companyId || null,
      status: data.status,
      notes: data.notes
    };
    const pwd = (data as any).password;
    if (pwd) payload.password = pwd;
    if (id) {
      await api.updateAdminAccount(id, payload);
    } else {
      await api.createAdminAccount(payload);
    }
    await loadAllData();
    showToast(t(id ? 'app.toast.accountUpdated' : 'app.toast.accountCreated').replace('{username}', data.username || ''));
  };

  const handleUpdateAccountPermissions = async (
    id: string,
    data: { role?: AdminAccount['role']; companyId?: string | null; status?: AdminAccount['status']; notes?: string; syncFromPortal?: boolean }
  ) => {
    const updated = await api.updateAdminAccountPermissions(id, data);
    await loadAllData();
    showToast(t('app.toast.accountUpdated').replace('{username}', updated.fullName || updated.username || ''));
  };

  const handleDeleteAdminAccount = async (id: string) => {
    const account = adminAccounts.find(a => a.id === id);
    setConfirmModal({
      title: t('app.confirm.deleteAccount').replace('{username}', account?.username || id),
      message: t('common.irreversible'),
      onConfirm: async () => {
        try {
          await api.deleteAdminAccount(id);
          showToast(t('app.toast.accountDeleted'));
          loadAllData();
        } catch (err: any) {
          showToast(`${t('app.toast.accountDeleteFailed')}: ${err.message}`, 'error');
        }
        setConfirmModal(null);
      }
    });
  };

  const handleSaveSystemSettings = async (settings: Array<{ settingKey: string; settingValue: string }>) => {
    try {
      const updated = await api.updateSystemSettings(settings);
      setSystemSettings(updated);
      showToast(t('app.toast.settingsSaved'));
    } catch (err: any) {
      showToast(`${t('app.toast.settingsSaveFailed')}: ${err.message}`, 'error');
    }
  };

  const handleSaveOrganization = async (type: 'company' | 'site' | 'department', data: any, id?: string) => {
    try {
      if (type === 'company') id ? await api.updateCompany(id, data) : await api.createCompany(data);
      if (type === 'site') id ? await api.updateSite(id, data) : await api.createSite(data);
      if (type === 'department') id ? await api.updateDepartment(id, data) : await api.createDepartment(data);
      await refreshOrganizationData();
      showToast(t('app.toast.organizationSaved'));
    } catch (err: any) {
      showToast(`${t('app.toast.organizationSaveFailed')}: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleDeleteDepartment = async (id: string) => {
    try {
      await api.deleteDepartment(id);
      await refreshOrganizationData();
      showToast(t('app.toast.departmentDeleted'));
    } catch (err: any) {
      showToast(`${t('app.toast.departmentDeleteFailed')}: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleDeleteSite = async (id: string) => {
    try {
      await api.deleteSite(id);
      await refreshOrganizationData();
      showToast(t('app.toast.siteDeleted'));
    } catch (err: any) {
      showToast(`${t('app.toast.siteDeleteFailed')}: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleDeleteCompany = async (id: string) => {
    try {
      await api.deleteCompany(id);
      await refreshOrganizationData();
      showToast(t('app.toast.companyDeleted'));
    } catch (err: any) {
      const message = err instanceof ApiError && err.code === 'COMPANY_IN_USE'
        ? t('organization.error.companyInUse')
        : `${t('app.toast.companyDeleteFailed')}: ${err.message}`;
      showToast(message, 'error');
      throw err;
    }
  };

  // Màn hình chờ kiểm tra phiên đăng nhập
  if (authChecking) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F8FAFD] via-white to-[#FFF7EF] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-600 dark:text-slate-300 gap-3">
        <RefreshCw className="w-8 h-8 animate-spin text-[#F6821F]" />
        <p className="text-sm font-semibold text-[#202124] dark:text-white">{t('app.loading.session')}</p>
      </div>
    );
  }

  // Chưa đăng nhập → hiển thị màn hình login
  if (!loggedInAccount) {
    return <LoginView authMode={authMode} onLocalLogin={async (username, password) => { await login(username, password); }} onSsoLogin={() => {
      localStorage.removeItem('it_asset_sso_logged_out');
      window.location.replace('/__asset_access');
    }} />;
  }

  if (loggedInAccount.mustChangePassword) {
    return (
      <FirstPasswordChangeView
        onChangePassword={newPassword => changePassword('', newPassword)}
      />
    );
  }

  return (
    <SystemSettingsProvider settings={systemSettings} companies={companies} account={loggedInAccount}>
      <div className="flex h-screen w-full bg-[#F8FAFD] dark:bg-[#0F172A] text-[#202124] dark:text-slate-100 font-sans overflow-hidden antialiased">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-[9999] pointer-events-none">
          <div
            className={`pointer-events-auto flex max-w-[min(32rem,calc(100vw-2rem))] items-center gap-2 px-4 py-3 rounded-xl shadow-lg shadow-slate-900/10 text-xs font-bold animate-bounce ${
              toast.type === 'success'
                ? 'bg-white text-[#202124] border border-emerald-200 dark:bg-slate-900 dark:text-white dark:border-emerald-500/50'
                : 'bg-white text-rose-900 border border-rose-200 dark:bg-rose-950 dark:text-rose-100 dark:border-rose-500/50'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={navigateToTab}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        loggedInAccount={loggedInAccount}
        onOpenAccountSettings={() => setAccountSettingsOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <div className="lg:hidden h-14 px-4 flex items-center gap-3 bg-white dark:bg-[#1E293B] border-b border-slate-200 dark:border-slate-700/70 shrink-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label={t('header.openMenu')}
            aria-expanded={isMobileMenuOpen}
            aria-controls="app-sidebar"
            className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-[#FFF7EF] hover:text-[#B85B00] dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6821F]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold text-[#202124] dark:text-white">IT SysAdmin</span>
          <div className="ml-auto">
            <ThemeSwitcher compact />
          </div>
        </div>

        <DemoBanner
          onReset={() => {
            void loadAllData(currentRole);
            showToast(t('demo.banner.resetDone'));
          }}
        />

        {/* Scrollable Views */}
        <main ref={mainScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 min-h-0 bg-[#F8FAFD] dark:bg-[#0F172A] scrollbar-auto-hide">
          {loading && laptops.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
              <RefreshCw className="w-8 h-8 animate-spin text-[#F6821F]" />
              <p className="text-sm font-semibold">{t('app.loading.data')}</p>
            </div>
          ) : (
            <div className="max-w-[1536px] mx-auto flex min-h-full w-full flex-col gap-6">
              <Suspense key={loggedInAccount.companyId || 'no-company'} fallback={<div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">{t('app.loading.screen')}</div>}>
                {activeTab === 'dashboard' && (
                <DashboardView
                  stats={stats}
                  companies={companies}
                  departments={departments}
                  laptops={laptops}
                  pcs={pcs}
                  monitors={monitors}
                  deskPhones={deskPhones}
                  users={users}
                  networkDevices={networkDevices}
                  licenses={licenses}
                  vendors={vendors}
                  credentials={credentials}
                  onNavigate={navigateToTab}
                  onNavigateToDetail={navigateToDetail}
                  onOpenAi={() => navigateToTab('mcp_api')}
                  canAccessTab={canOpenTab}
                />
              )}

              {activeTab === 'laptops' && (
                <LaptopsView
                  laptops={laptops}
                  rentalContracts={rentalContracts}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  users={users}
                  detailId={detailId}
                  onOpenDetail={id => navigateToDetail('laptops', id)}
                  onCloseDetail={() => replaceToTab('laptops')}
                  onAddLaptop={companyId => {
                    setAssetCreateCompanyId(companyId === 'ALL' ? '' : companyId);
                    setEditingLaptop(null);
                    setIsLaptopModalOpen(true);
                  }}
                  onCompanyFilterChange={setAssetCreateCompanyId}
                  onEditLaptop={lap => {
                    setEditingLaptop(lap);
                    setIsLaptopModalOpen(true);
                  }}
                  onHandover={lap => {
                    setHandoverAsset(lap);
                    setHandoverAssetType('laptop');
                  }}
                  onPrintHandoverDoc={lap => setDocAsset(lap)}
                  canEdit={hasPermission(currentRole, 'edit_assets')}
                  canManageRentalContracts={hasPermission(currentRole, 'edit_assets')}
                  onCreateRentalContract={createLaptopRentalContract}
                  onUpdateRentalContract={updateLaptopRentalContract}
                />
              )}

              {activeTab === 'pcs' && (
                <PCsView
                  pcs={pcs}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  users={users}
                  detailId={detailId}
                  onOpenDetail={id => navigateToDetail('pcs', id)}
                  onCloseDetail={() => replaceToTab('pcs')}
                  onAddPc={companyId => {
                    setAssetCreateCompanyId(companyId === 'ALL' ? '' : companyId);
                    setEditingPc(null);
                    setIsPcModalOpen(true);
                  }}
                  onCompanyFilterChange={setAssetCreateCompanyId}
                  onEditPc={pc => {
                    setEditingPc(pc);
                    setIsPcModalOpen(true);
                  }}
                  onHandover={pc => {
                    setHandoverAsset(pc);
                    setHandoverAssetType('pc');
                  }}
                  onPrintHandoverDoc={pc => setDocAsset(pc)}
                  canEdit={hasPermission(currentRole, 'edit_assets')}
                />
              )}

              {activeTab === 'monitors' && (
                <MonitorsView
                  monitors={monitors}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  users={users}
                  detailId={detailId}
                  onOpenDetail={id => navigateToDetail('monitors', id)}
                  onCloseDetail={() => replaceToTab('monitors')}
                  onAddMonitor={companyId => {
                    setMonitorCreateCompanyId(companyId === 'ALL' ? '' : companyId);
                    setEditingMonitor(null);
                    setIsMonitorModalOpen(true);
                  }}
                  onCompanyFilterChange={setMonitorCreateCompanyId}
                  onEditMonitor={mon => {
                    setEditingMonitor(mon);
                    setIsMonitorModalOpen(true);
                  }}
                  canEdit={hasPermission(currentRole, 'edit_assets')}
                />
              )}

              {activeTab === 'desk-phones' && (
                <DeskPhonesView
                  items={deskPhones}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  users={users}
                  detailId={detailId}
                  onOpenDetail={id => navigateToDetail('desk-phones', id)}
                  onCloseDetail={() => replaceToTab('desk-phones')}
                  onAdd={companyId => {
                    setAssetCreateCompanyId(companyId === 'ALL' ? '' : companyId);
                    setEditingDeskPhone(null);
                    setIsDeskPhoneModalOpen(true);
                  }}
                  onCompanyFilterChange={setAssetCreateCompanyId}
                  onEdit={item => {
                    setEditingDeskPhone(item);
                    setIsDeskPhoneModalOpen(true);
                  }}
                  canEdit={hasPermission(currentRole, 'edit_assets')}
                />
              )}

              {activeTab === 'seat-map' && (
                <SeatMapView users={users} companies={companies} laptops={laptops} pcs={pcs} monitors={monitors} canEdit={hasPermission(currentRole, 'edit_assets')} />
              )}

              {activeTab === 'users' && (
                <UsersView
                  users={users}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  laptops={laptops}
                  pcs={pcs}
                  monitors={monitors}
                  deskPhones={deskPhones}
                  licenses={licenses}
                  detailId={detailId}
                  onOpenDetail={id => navigateToDetail('users', id)}
                  onCloseDetail={() => replaceToTab('users')}
                  onAddUser={() => {
                    setEditingUser(null);
                    setIsUserModalOpen(true);
                  }}
                  onEditUser={usr => {
                    setEditingUser(usr);
                    setIsUserModalOpen(true);
                  }}
                  onToggleStatus={handleToggleUserStatus}
                  onReturnAssets={handleReturnUserAssets}
                  returnAssetsRequestId={returnAssetsRequestId}
                  onReturnAssetsRequestHandled={() => setReturnAssetsRequestId(null)}
                  offboardRequestId={offboardRequestId}
                  onOffboardRequestHandled={() => setOffboardRequestId(null)}
                  canEdit={hasPermission(currentRole, 'edit_users')}
                />
              )}

              {activeTab === 'mailing' && (
                <MailingListsView
                  companies={companies}
                  departments={departments}
                  canEdit={hasPermission(currentRole, 'manage_mailing')}
                />
              )}

              {activeTab === 'network' && <NetworkDevicesView items={networkDevices} companies={companies} sites={sites} detailId={detailId} onOpenDetail={id => navigateToDetail('network', id)} onCloseDetail={() => replaceToTab('network')} canEdit={hasPermission(currentRole, 'edit_assets')} onAdd={companyId => { setAssetCreateCompanyId(companyId === 'ALL' ? '' : companyId); setEditingResource(null); setResourceModal('network'); }} onCompanyFilterChange={setAssetCreateCompanyId} onEdit={item => { setEditingResource(item); setResourceModal('network'); }} />}
              {activeTab === 'licenses' && <LicensesView items={licenses} companies={companies} users={users} detailId={detailId} onOpenDetail={id => navigateToDetail('licenses', id)} onCloseDetail={() => replaceToTab('licenses')} onAdd={() => { setEditingResource(null); setResourceModal('license'); }} onEdit={item => { setEditingResource(item); setResourceModal('license'); }} onCopy={copyToClipboard} canEdit={hasPermission(currentRole, 'edit_services')} />}
              {activeTab === 'vendors' && <VendorsView items={vendors} companies={companies} detailId={detailId} onOpenDetail={id => navigateToDetail('vendors', id)} onCloseDetail={() => replaceToTab('vendors')} canEdit={hasPermission(currentRole, 'edit_services')} onAdd={() => { setEditingResource(null); setResourceModal('vendor'); }} onEdit={item => { setEditingResource(item); setResourceModal('vendor'); }} onCopy={copyToClipboard} />}
              {activeTab === 'credentials' && <CredentialsView items={credentials} companies={companies} detailId={detailId} onOpenDetail={id => navigateToDetail('credentials', id)} onCloseDetail={() => replaceToTab('credentials')} canEdit={hasPermission(currentRole, 'edit_services')} onAdd={() => { setEditingResource(null); setResourceModal('credential'); }} onEdit={item => { setEditingResource(item); setResourceModal('credential'); }} onCopy={copyToClipboard} />}

              {activeTab === 'archive' && <ArchiveView items={archivedAssets} users={users} laptops={laptops} pcs={pcs} monitors={monitors} deskPhones={deskPhones} licenses={licenses} departments={departments} companies={companies} archivedTickets={archivedTickets} onRestore={handleRestoreArchived} onPermanentDelete={handlePermanentDeleteArchived} onRestoreUser={handleRestoreUser} onPermanentDeleteUser={handlePermanentDeleteUser} onRestoreTicket={handleRestoreArchivedTicket} onPermanentDeleteTicket={handlePermanentDeleteArchivedTicket} />}

              {activeTab === 'tickets' && (
                <TicketsView
                  tickets={tickets}
                  users={users}
                  summary={ticketSummary}
                  onRefresh={refreshTickets}
                  onView={navigateToTicket}
                  onCreate={() => setIsTicketCreateOpen(true)}
                  onCreateAgent={() => setIsAgentTicketOpen(true)}
                />
              )}

              {activeTab === 'mcp_api' && <McpApiHubView currentRole={currentRole} accounts={adminAccounts} loggedInAccount={loggedInAccount} sessionId={aiSessionId} onNavigateToSession={navigateToChatSession} onInvalidSession={() => replaceToTab('mcp_api')} />}

                {activeTab === 'settings' && (
                <SettingsView
                  accounts={adminAccounts}
                  settings={systemSettings}
                  currentRole={currentRole}
                  onSaveAccount={handleSaveAdminAccount}
                  onUpdateAccountPermissions={handleUpdateAccountPermissions}
                  onDeleteAccount={handleDeleteAdminAccount}
                  onSaveSettings={handleSaveSystemSettings}
                  companies={companies}
                  sites={sites}
                  departments={departments}
                  defaultCompanyId={systemSettings.find(setting => setting.settingKey === 'organization_default_company_id')?.settingValue || ''}
                  onSaveCompany={(data, id) => handleSaveOrganization('company', data, id)}
                  onDeleteCompany={handleDeleteCompany}
                  onSaveSite={(data, id) => handleSaveOrganization('site', data, id)}
                  onDeleteSite={handleDeleteSite}
                  onSaveDepartment={(data, id) => handleSaveOrganization('department', data, id)}
                  onDeleteDepartment={handleDeleteDepartment}
                  onRefreshAll={loadAllData}
                />
                )}
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {/* MODALS */}
      <Suspense fallback={
        <div role="status" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/30">
          <div className="flex items-center gap-2 rounded-lg bg-white px-4 py-3 text-sm text-slate-700 shadow-lg">
            <RefreshCw className="h-4 w-4 animate-spin" />
            {t('app.loading.screen')}
          </div>
        </div>
      }>
      {isLaptopModalOpen && <LaptopModal
        isOpen={isLaptopModalOpen}
        onClose={() => {
          setIsLaptopModalOpen(false);
          setEditingLaptop(null);
        }}
        onSave={handleSaveLaptop}
        onArchive={editingLaptop ? () => {
          const asset = editingLaptop;
          setIsLaptopModalOpen(false);
          setEditingLaptop(null);
          setArchiveModal({
            title: `Laptop SN: ${asset.serialNumber || asset.id}`,
            onConfirm: reason => {
              handleDeleteLaptop(asset.id, reason);
              setArchiveModal(null);
            }
          });
        } : undefined}
        onReturn={editingLaptop ? () => {
          setReturnAsset(editingLaptop);
          setReturnAssetType('laptop');
          setIsLaptopModalOpen(false);
          setEditingLaptop(null);
        } : undefined}
        initialData={editingLaptop}
        initialCompanyId={assetCreateCompanyId}
        users={users}
        companies={companies}
        sites={sites}
        departments={departments}
      />}

      {isPcModalOpen && <PcModal
        isOpen={isPcModalOpen}
        onClose={() => {
          setIsPcModalOpen(false);
          setEditingPc(null);
        }}
        onSave={handleSavePc}
        onArchive={editingPc ? () => {
          const asset = editingPc;
          setIsPcModalOpen(false);
          setEditingPc(null);
          setArchiveModal({
            title: `PC: ${asset.pcNumber || asset.id}`,
            onConfirm: reason => {
              handleDeletePc(asset.id, reason);
              setArchiveModal(null);
            }
          });
        } : undefined}
        onReturn={editingPc ? () => {
          setReturnAsset(editingPc);
          setReturnAssetType('pc');
          setIsPcModalOpen(false);
          setEditingPc(null);
        } : undefined}
        initialData={editingPc}
        initialCompanyId={assetCreateCompanyId}
        users={users}
        companies={companies}
        sites={sites}
        departments={departments}
      />}

      {isMonitorModalOpen && <MonitorModal
        isOpen={isMonitorModalOpen}
        onClose={() => {
          setIsMonitorModalOpen(false);
          setEditingMonitor(null);
        }}
        onSave={handleSaveMonitor}
        onArchive={editingMonitor ? () => {
          const asset = editingMonitor;
          setIsMonitorModalOpen(false);
          setEditingMonitor(null);
          setArchiveModal({
            title: `Màn hình: ${asset.monitorNumber || asset.id}`,
            onConfirm: reason => {
              handleDeleteMonitor(asset.id, reason);
              setArchiveModal(null);
            }
          });
        } : undefined}
        onReturn={editingMonitor ? () => {
          setReturnAsset(editingMonitor);
          setReturnAssetType('monitor');
          setIsMonitorModalOpen(false);
          setEditingMonitor(null);
        } : undefined}
        initialData={editingMonitor}
        initialCompanyId={monitorCreateCompanyId}
        users={users}
        companies={companies}
        monitors={monitors}
        sites={sites}
        departments={departments}
      />}

      {isDeskPhoneModalOpen && <DeskPhoneModal
        isOpen={isDeskPhoneModalOpen}
        onClose={() => {
          setIsDeskPhoneModalOpen(false);
          setEditingDeskPhone(null);
        }}
        onSave={handleSaveDeskPhone}
        onArchive={editingDeskPhone ? () => {
          const item = editingDeskPhone;
          setIsDeskPhoneModalOpen(false);
          setEditingDeskPhone(null);
          setArchiveModal({
            title: `${t('asset.type.deskPhone')}: ${item.deviceCode || item.id}`,
            onConfirm: reason => {
              handleDeleteDeskPhone(item.id, reason);
              setArchiveModal(null);
            }
          });
        } : undefined}
        onReturn={editingDeskPhone ? () => {
          setReturnAsset(editingDeskPhone);
          setReturnAssetType('desk_phone');
          setIsDeskPhoneModalOpen(false);
          setEditingDeskPhone(null);
        } : undefined}
        initialData={editingDeskPhone}
        initialCompanyId={assetCreateCompanyId}
        users={users}
        companies={companies}
        deskPhones={deskPhones}
        sites={sites}
        departments={departments}
      />}

      {isUserModalOpen && <UserModal
        isOpen={isUserModalOpen}
        onClose={() => {
          setIsUserModalOpen(false);
          setEditingUser(null);
        }}
        onSave={handleSaveUser}
        initialData={editingUser}
        companies={companies}
        sites={sites}
        departments={departments}
        laptops={laptops}
        pcs={pcs}
        monitors={monitors}
        deskPhones={deskPhones}
        canReturnAssets={Boolean(editingUser && (
          laptops.some(asset => asset.assignedUserId === editingUser.id) ||
          pcs.some(asset => asset.assignedUserId === editingUser.id) ||
          monitors.some(asset => asset.assignedUserId === editingUser.id) ||
          deskPhones.some(asset => asset.assignedUserId === editingUser.id) ||
          licenses.some(license => String(license.assignedTo || '').split(',').map(id => id.trim()).includes(editingUser.employeeId))
        ))}
        onReturnAssets={user => {
          setIsUserModalOpen(false);
          setEditingUser(null);
          setReturnAssetsRequestId(user.id);
        }}
        onOffboard={user => {
          setIsUserModalOpen(false);
          setEditingUser(null);
          setOffboardRequestId(user.id);
        }}
      />}

      {handoverAsset && <HandoverModal
        isOpen={!!handoverAsset}
        onClose={() => setHandoverAsset(null)}
        asset={handoverAsset}
        assetType={handoverAssetType}
        users={users}
        departments={departments}
        onConfirm={handleConfirmHandover}
      />}

      {returnAsset && <ReturnModal
        isOpen={!!returnAsset}
        onClose={() => setReturnAsset(null)}
        asset={returnAsset}
        assetType={returnAssetType}
        onConfirm={handleConfirmReturn}
      />}

      {docAsset && <HandoverDocModal
        isOpen={!!docAsset}
        onClose={() => setDocAsset(null)}
        asset={docAsset}
        deliveredBy={loggedInAccount?.fullName || loggedInAccount?.username || ''}
        wifiCredentials={hasPermission(currentRole, 'view_services') ? credentials : []}
        canViewWifiCredentials={hasPermission(currentRole, 'view_services')}
      />}

      {resourceModal && <ResourceModal
        isOpen={true}
        onClose={() => { setResourceModal(null); setEditingResource(null); }}
        onSave={saveResource}
        onArchive={editingResource ? () => {
          const resource = resourceModal;
          const item = editingResource;
          const label = resource === 'license' ? 'License'
            : resource === 'network' ? 'Thiết bị mạng'
              : resource === 'vendor' ? 'Đối tác' : 'Credential';
          const name = resource === 'license' ? item.softwareName
            : resource === 'network' ? item.deviceName
              : resource === 'vendor' ? item.name : item.title;
          setResourceModal(null);
          setEditingResource(null);
          setArchiveModal({
            title: `${label}: ${name || item.id}`,
            onConfirm: reason => {
              deleteResource(resource, item.id, reason);
              setArchiveModal(null);
            }
          });
        } : undefined}
        onReturn={resourceModal === 'license' && editingResource?.assignedTo ? () => {
          const license = editingResource;
          setResourceModal(null);
          setEditingResource(null);
          handleReturnLicense(license);
        } : undefined}
        initialData={editingResource}
        initialCompanyId={resourceModal === 'network' ? assetCreateCompanyId : undefined}
        resource={resourceModal}
        users={users}
        companies={companies}
        sites={sites}
        vendors={vendors}
      />}

      {archiveModal && <ReasonModal isOpen onClose={() => setArchiveModal(null)} title={archiveModal.title} onConfirm={archiveModal.onConfirm} />}

      {ticketDetail && (
        <TicketDetailModal
          detail={ticketDetail}
          users={users}
          companies={companies}
          departments={departments}
          onClose={() => {
            closeTicketDetail();
            replaceToTab('tickets');
          }}
          onApprove={handleApproveTicket}
          onRun={handleRunTicket}
          onVerifyMailbox={handleVerifyMailbox}
          onArchive={handleArchiveTicket}
          onUpdate={handleUpdateTicket}
          onTaskDone={handleTaskDone}
          onAddTask={handleAddTask}
          onDeleteTask={handleDeleteTask}
          onUpdateTaskParams={handleUpdateTaskParams}
        />
      )}

      {isTicketCreateOpen && (
        <TicketCreateModal onClose={() => setIsTicketCreateOpen(false)} onCreate={handleCreateTicket} users={users} defaultCreatedBy={getCurrentUserName(currentRole, adminAccounts, loggedInAccount)} />
      )}

      {isAgentTicketOpen && (
        <AgentTicketModal onClose={() => setIsAgentTicketOpen(false)} onCreate={handleCreateAgentTicket} defaultCreatedBy={getCurrentUserName(currentRole, adminAccounts, loggedInAccount)} companies={companies} departments={departments} />
      )}

      {accountSettingsOpen && (
        <AccountSettingsModal
          account={loggedInAccount}
          companies={companies}
          onClose={() => setAccountSettingsOpen(false)}
          onChangePassword={changePassword}
          onSaveCompany={updateDefaultCompany}
        />
      )}

      {/* Confirm modal luôn trên top (render sau tất các modal) */}
      {confirmModal && <ConfirmModal isOpen onClose={() => setConfirmModal(null)} title={confirmModal.title} message={confirmModal.message} onConfirm={confirmModal.onConfirm} />}
      </Suspense>
      </div>
    </SystemSettingsProvider>
  );
}
