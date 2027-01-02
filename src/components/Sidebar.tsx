import React from 'react';
import {
  LayoutDashboard,
  Laptop,
  Monitor,
  Phone,
  HardDrive,
  Armchair,
  Users,
  Bot,
  Server,
  Layers,
  Network,
  KeyRound,
  Handshake,
  ShieldCheck,
  Archive,
  Ticket,
  Mail,
  Settings,
  LogOut
} from 'lucide-react';
import { AdminAccount } from '../types';
import { useAutoHideScrollbar } from '../lib/useAutoHideScrollbar';
import { hasPermission } from '../lib/permissions';
import { useLanguage } from '../providers/LanguageProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';

export type ActiveTab = 'dashboard' | 'tickets' | 'laptops' | 'pcs' | 'monitors' | 'desk-phones' | 'seat-map' | 'users' | 'mailing' | 'network' | 'licenses' | 'vendors' | 'credentials' | 'archive' | 'mcp_api' | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  loggedInAccount?: AdminAccount | null;
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isMobileOpen,
  onCloseMobile,
  loggedInAccount,
  onOpenAccountSettings,
  onLogout
}) => {
  const { t } = useLanguage();
  const navScrollRef = useAutoHideScrollbar<HTMLElement>();
  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Tổng quan', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'tickets', label: 'Ticket', icon: <Ticket className="w-4 h-4" /> },
    { id: 'users', label: 'Nhân viên', icon: <Users className="w-4 h-4" /> },
    { id: 'laptops', label: 'Laptop', icon: <Laptop className="w-4 h-4" /> },
    { id: 'pcs', label: 'Máy tính bàn', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'monitors', label: 'Màn hình', icon: <Monitor className="w-4 h-4" /> },
    { id: 'desk-phones', label: 'Điện thoại bàn', icon: <Phone className="w-4 h-4" /> },
    { id: 'seat-map', label: 'Sơ đồ chỗ ngồi', icon: <Armchair className="w-4 h-4" /> },
    { id: 'network', label: 'Thiết bị ', icon: <Network className="w-4 h-4" /> },
    { id: 'licenses', label: 'Dịch vụ', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'vendors', label: 'Đối tác', icon: <Handshake className="w-4 h-4" /> },
    { id: 'mailing', label: 'Mailing List', icon: <Mail className="w-4 h-4" /> },
    { id: 'credentials', label: 'Két Mật khẩu', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'archive', label: 'Kho lưu trữ', icon: <Archive className="w-4 h-4" /> },
    { id: 'mcp_api', label: 'AI Agent', icon: <Bot className="w-4 h-4" /> },
    { id: 'settings', label: 'Cài đặt', icon: <Settings className="w-4 h-4" /> }
  ];
  const visibleNavItems = navItems.filter(item => {
    if (!loggedInAccount || item.id === 'dashboard' || ['laptops', 'pcs', 'monitors', 'desk-phones'].includes(item.id)) return true;
    if (item.id === 'network') return hasPermission(loggedInAccount.role, 'view_network');
    if (item.id === 'tickets') return hasPermission(loggedInAccount.role, 'manage_tickets');
    if (item.id === 'users') return hasPermission(loggedInAccount.role, 'view_users');
    if (item.id === 'mailing') return hasPermission(loggedInAccount.role, 'view_mailing');
    if (item.id === 'vendors') return hasPermission(loggedInAccount.role, 'view_vendors');
    if (['licenses', 'credentials'].includes(item.id)) return hasPermission(loggedInAccount.role, 'view_services');
    if (item.id === 'settings') return hasPermission(loggedInAccount.role, 'manage_settings');
    if (item.id === 'archive') return loggedInAccount.role !== 'user';
    if (item.id === 'mcp_api') return loggedInAccount.role !== 'user';
    return true;
  });

  return (
    <>
      {/* Mobile backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      <aside
        id="app-sidebar"
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200/90 dark:bg-[#1E293B] dark:border-slate-700/70 flex flex-col shrink-0 transition-transform duration-200 ease-in-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-3.5 py-3.5 flex flex-col gap-2.5 border-b border-slate-200/80 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                onCloseMobile?.();
              }}
              aria-label={`IT SysAdmin - ${t('nav.overview')}`}
              title={t('nav.backToOverview')}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-md text-left hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6821F]"
            >
              <div className="w-8 h-8 bg-[#F6821F] rounded-lg flex items-center justify-center text-white shadow-sm shadow-orange-500/20 shrink-0">
                <Server className="w-4 h-4" />
              </div>
              <span className="min-w-0">
                <span className="text-[#202124] dark:text-white font-bold text-sm tracking-tight block leading-tight whitespace-nowrap">IT SysAdmin</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium block mt-0.5 leading-tight truncate">{t('brand.subtitle')}</span>
              </span>
            </button>
            {onCloseMobile && (
              <button
                onClick={onCloseMobile}
                className="lg:hidden text-slate-500 hover:text-[#202124] dark:hover:text-white p-1 shrink-0"
              >
                ✕
              </button>
            )}
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <ThemeSwitcher compact />
            <LanguageSwitcher variant="light" compact />
          </div>
        </div>

        {/* Navigation List */}
        <nav ref={navScrollRef} className="flex-1 px-3 space-y-1 py-4 overflow-y-auto scrollbar-auto-hide">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t('nav.management')}
          </div>
          {visibleNavItems.filter(item => item.id === 'dashboard' || item.id === 'tickets').map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                onClick={() => {
                  setActiveTab(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                className={`group w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[#FFF3E6] text-[#B85B00] dark:bg-[#F6821F]/20 dark:text-[#FF9E44] font-semibold ring-1 ring-inset ring-[#F6821F]/25 dark:ring-[#F6821F]/35'
                    : 'text-[#3C4043] dark:text-slate-300 font-medium hover:bg-[#F8FAFD] dark:hover:bg-slate-800 hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={isActive ? 'text-[#F6821F]' : 'text-slate-400 group-hover:text-[#F6821F]'}>{item.icon}</span>
                  <span>{t(`nav.${item.id === 'dashboard' ? 'overview' : item.id === 'desk-phones' ? 'deskPhones' : item.id}`)}</span>
                </div>
              </button>
            );
          })}

          <div className="px-3 pt-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t('nav.infrastructure')}
          </div>
          {visibleNavItems.filter(item => ['users', 'laptops', 'pcs', 'monitors', 'desk-phones', 'seat-map'].includes(item.id)).map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                onClick={() => { setActiveTab(item.id); if (onCloseMobile) onCloseMobile(); }}
                className={`group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[#FFF3E6] text-[#B85B00] dark:bg-[#F6821F]/20 dark:text-[#FF9E44] font-semibold ring-1 ring-inset ring-[#F6821F]/25 dark:ring-[#F6821F]/35'
                    : 'text-[#3C4043] dark:text-slate-300 font-medium hover:bg-[#F8FAFD] dark:hover:bg-slate-800 hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                <span className={isActive ? 'text-[#F6821F]' : 'text-slate-400 group-hover:text-[#F6821F]'}>{item.icon}</span>
                <span>{t(`nav.${item.id === 'desk-phones' ? 'deskPhones' : item.id}`)}</span>
              </button>
            );
          })}
          <div className="px-3 pt-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('nav.services')}</div>
          {visibleNavItems.filter(item => ['network', 'licenses', 'vendors', 'mailing'].includes(item.id)).map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                onClick={() => { setActiveTab(item.id); if (onCloseMobile) onCloseMobile(); }}
                className={`group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[#FFF3E6] text-[#B85B00] dark:bg-[#F6821F]/20 dark:text-[#FF9E44] font-semibold ring-1 ring-inset ring-[#F6821F]/25 dark:ring-[#F6821F]/35'
                    : 'text-[#3C4043] dark:text-slate-300 font-medium hover:bg-[#F8FAFD] dark:hover:bg-slate-800 hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                <span className={isActive ? 'text-[#F6821F]' : 'text-slate-400 group-hover:text-[#F6821F]'}>{item.icon}</span>
                <span>{t(`nav.${item.id}`)}</span>
              </button>
            );
          })}
          <div className="px-3 pt-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">{t('nav.security')}</div>
          {visibleNavItems.filter(item => ['credentials', 'archive', 'mcp_api', 'settings'].includes(item.id)).map(item => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                onClick={() => {
                  setActiveTab(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                className={`group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[#FFF3E6] text-[#B85B00] dark:bg-[#F6821F]/20 dark:text-[#FF9E44] font-semibold ring-1 ring-inset ring-[#F6821F]/25 dark:ring-[#F6821F]/35'
                    : 'text-[#3C4043] dark:text-slate-300 font-medium hover:bg-[#F8FAFD] dark:hover:bg-slate-800 hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                <span className={isActive ? 'text-[#F6821F]' : 'text-slate-400 group-hover:text-[#F6821F]'}>{item.icon}</span>
                <span>{t(`nav.${item.id}`)}</span>
              </button>
            );
          })}
        </nav>

        {/* Logged-in user */}
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-700/60">
          {loggedInAccount && (
            <div className="rounded-lg border border-slate-200/90 dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/70 px-2.5 py-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-[#FFF0E2] dark:bg-[#F6821F]/20 text-[#B85B00] dark:text-[#FF9E44] ring-1 ring-[#F6821F]/25 flex items-center justify-center text-[11px] font-bold shrink-0">
                  {(loggedInAccount.fullName || loggedInAccount.username).charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#202124] dark:text-white truncate">{loggedInAccount.fullName || loggedInAccount.username}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">@{loggedInAccount.username}</div>
                </div>
                {onOpenAccountSettings && (
                  <button
                    onClick={onOpenAccountSettings}
                    title={t('account.settings.open')}
                    aria-label={t('account.settings.open')}
                    className="p-1.5 text-slate-500 hover:text-[#B85B00] hover:bg-[#FFF0E2] rounded-lg transition shrink-0"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}
                {onLogout && (
                  <button
                    onClick={onLogout}
                    title={t('nav.logout')}
                    aria-label={t('nav.logout')}
                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

      </aside>
    </>
  );
};
