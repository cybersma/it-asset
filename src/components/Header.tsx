import React from 'react';
import {
  Search,
  Download,
  Upload,
  Sparkles,
  Menu,
  ShieldCheck,
  Crown,
  User as UserIcon
} from 'lucide-react';
import { ActiveTab } from './Sidebar';
import { AdminRole } from '../types';
import { useLanguage } from '../providers/LanguageProvider';

interface HeaderProps {
  activeTab: ActiveTab;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onOpenMobileMenu: () => void;
  onOpenAiCopilot: () => void;
  onExportExcel: () => void;
  onOpenExcelHub: () => void;
  currentRole?: AdminRole;
  onChangeRole?: (role: AdminRole) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  searchQuery,
  setSearchQuery,
  onOpenMobileMenu,
  onOpenAiCopilot,
  onExportExcel,
  onOpenExcelHub,
  currentRole = 'super_admin',
  onChangeRole,
}) => {
  const { t } = useLanguage();
  const searchableTabs: ActiveTab[] = ['users', 'laptops', 'pcs', 'monitors', 'desk-phones', 'network', 'licenses', 'vendors', 'credentials'];
  const showSearch = searchableTabs.includes(activeTab);
  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return t('header.title.dashboard');
      case 'laptops':
        return t('header.title.laptops');
      case 'pcs':
        return t('header.title.pcs');
      case 'monitors':
        return t('header.title.monitors');
      case 'desk-phones':
        return t('nav.deskPhones');
      case 'users':
        return t('header.title.users');
      case 'excel':
        return t('header.title.excel');
      case 'mcp_api':
        return t('header.title.ai');
      case 'settings':
        return t('header.title.settings');
      default:
        return t('header.title.default');
    }
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between shrink-0 z-30 shadow-xs">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100"
          title={t('header.openMenu')}
        >
          <Menu className="w-5 h-5" />
        </button>

        {showSearch && <div className="relative w-60 sm:w-80 md:w-96">
          <input type="text" aria-label={t('header.search')} placeholder={t('header.search')} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="w-full bg-slate-100 border-none rounded-lg py-2 pl-9 pr-4 text-sm focus:ring-2 focus:ring-blue-500 text-slate-800 placeholder-slate-400" />
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        </div>}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Role switcher */}
        {onChangeRole && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="hidden md:inline text-[10px] font-bold uppercase text-slate-400">{t('header.role')}</span>
            {currentRole === 'super_admin' ? <Crown className="w-3.5 h-3.5 text-rose-500" /> : currentRole === 'admin' ? <ShieldCheck className="w-3.5 h-3.5 text-blue-500" /> : <UserIcon className="w-3.5 h-3.5 text-slate-400" />}
            <select
              value={currentRole}
              onChange={e => onChangeRole(e.target.value as AdminRole)}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
              title={t('header.roleSwitcher')}
            >
              <option value="user">User</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </div>
        )}

        <button
          id="header-btn-import-excel"
          onClick={onOpenExcelHub}
          className="hidden sm:flex items-center gap-2 px-3.5 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <Upload className="w-4 h-4 text-slate-500" />
          <span>{t('header.importExcel')}</span>
        </button>

        <button
          id="header-btn-export-excel"
          onClick={onExportExcel}
          className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 shadow-sm shadow-blue-200 transition-colors"
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">{t('header.exportReport')}</span>
          <span className="sm:hidden">{t('header.export')}</span>
        </button>

        {/* AI Copilot shortcut */}
        <button
          id="header-btn-ai"
          onClick={onOpenAiCopilot}
          className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg text-xs sm:text-sm font-medium hover:bg-indigo-100 transition-colors"
          title={t('header.openAiCopilot')}
        >
          <Sparkles className="w-4 h-4 text-indigo-600" />
          <span className="hidden lg:inline">AI Copilot</span>
        </button>
      </div>
    </header>
  );
};
