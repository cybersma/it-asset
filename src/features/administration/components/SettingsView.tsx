import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import {
  Settings,
  ShieldCheck,
  Shield,
  UserCog,
  Plus,
  Search,
  Save,
  FileText,
  Trash2,
  Edit2,
  X,
  Pencil,
  Crown,
  User as UserIcon,
  Lock,
  Bell,
  Database,
  FileSpreadsheet,
  Download,
  Upload,
  RefreshCw,
  Clock3,
  HardDrive,
  CheckCircle2,
  SlidersHorizontal,
  AlertCircle,
  Bot,
  ListChecks
} from 'lucide-react';
import { AdminAccount, AdminRole, SystemSetting, Company, Site, Department, BackupAudit, BackupFile, NotificationEvent, AlertEvent } from '../../../types';
import { OrganizationSettings } from '../../organization/components/OrganizationSettings';
import { api } from '../../../lib/api';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { matchesSearch } from '../../../lib/search-utils';
import { useLanguage } from '../../../providers/LanguageProvider';
import { useAuth } from '../../../providers/AuthProvider';
import { getSystemAlertTitle } from '../../../lib/system-alerts';

declare const __APP_VERSION__: string;

const ExcelHubView = lazy(() => import('./ExcelHubView').then(module => ({ default: module.ExcelHubView })));

interface SettingsViewProps {
  accounts: AdminAccount[];
  settings: SystemSetting[];
  currentRole: AdminRole;
  onSaveAccount: (data: Partial<AdminAccount>, id?: string) => Promise<void>;
  onUpdateAccountPermissions?: (
    id: string,
    data: { role?: AdminRole; companyId?: string | null; status?: AdminAccount['status']; notes?: string; syncFromPortal?: boolean }
  ) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onSaveSettings: (settings: Array<{ settingKey: string; settingValue: string }>) => Promise<void>;
  companies: Company[];
  sites: Site[];
  departments: Department[];
  defaultCompanyId: string;
  onSaveCompany: (data: Partial<Company>, id?: string) => Promise<void>;
  onDeleteCompany: (id: string) => Promise<void>;
  onSaveSite: (data: Partial<Site>, id?: string) => Promise<void>;
  onDeleteSite: (id: string) => Promise<void>;
  onSaveDepartment: (data: Partial<Department>, id?: string) => Promise<void>;
  onDeleteDepartment: (id: string) => Promise<void>;
  onRefreshAll: () => void;
}

const ROLE_BADGE: Record<AdminRole, { label: string; className: string; icon: React.ReactNode }> = {
  super_admin: {
    label: 'Super Admin',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: <Crown className="w-3 h-3" />
  },
  admin: {
    label: 'Admin',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <ShieldCheck className="w-3 h-3" />
  },
  user: {
    label: 'User',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: <UserIcon className="w-3 h-3" />
  }
};

const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode }> = {
  GENERAL: { label: 'Thông tin chung', icon: <SlidersHorizontal className="w-4 h-4" /> },
  SECURITY: { label: 'Bảo mật', icon: <Lock className="w-4 h-4" /> },
  NOTIFICATION: { label: 'Thông báo & Cảnh báo', icon: <Bell className="w-4 h-4" /> },
  BACKUP: { label: 'Sao lưu dữ liệu', icon: <Database className="w-4 h-4" /> },
  AI_AGENT: { label: 'AI Agent', icon: <Bot className="w-4 h-4" /> },
  N8N: { label: 'Tích hợp n8n', icon: <Bot className="w-4 h-4" /> }
};

const TAB_META = {
  system: 'Hệ thống',
  integrations: 'Tích hợp & Webhook',
  organization: 'Tổ chức',
  data: 'Dữ liệu Excel',
  backup: 'Backup',
  accounts: 'Tài khoản',
  audit: 'Nhật ký hệ thống'
  ,notifications: 'Quản lý thông báo'
} as const;

const PROVIDER_MODELS: Record<string, Array<{ value: string; label: string }>> = {
  gemini: [
    { value: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }
  ],
  openai: [{ value: 'gpt-4o-mini', label: 'GPT-4o mini' }, { value: 'gpt-4o', label: 'GPT-4o' }],
  deepseek: [{ value: 'deepseek-chat', label: 'DeepSeek Chat' }, { value: 'deepseek-reasoner', label: 'DeepSeek Reasoner' }],
  openrouter: [{ value: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o mini' }, { value: 'anthropic/claude-3.5-sonnet', label: 'Anthropic Claude 3.5 Sonnet' }],
  cloudflare: [{ value: '@cf/qwen/qwen3-30b-a3b-fp8', label: 'Qwen3 30B A3B (Workers AI)' }],
  anthropic: [{ value: 'claude-sonnet-5', label: 'Claude Sonnet 5' }]
};

const LAPTOP_BRANDS_SETTING = 'asset_laptop_brands';

export const SettingsView: React.FC<SettingsViewProps> = ({
  accounts,
  settings,
  currentRole,
  onSaveAccount,
  onUpdateAccountPermissions,
  onDeleteAccount,
  onSaveSettings,
  companies,
  sites,
  departments,
  defaultCompanyId,
  onSaveCompany,
  onDeleteCompany,
  onSaveSite,
  onDeleteSite,
  onSaveDepartment,
  onDeleteDepartment,
  onRefreshAll,
}) => {
  const { t, language } = useLanguage();
  const displayVersion = __APP_VERSION__.startsWith('v') ? __APP_VERSION__ : `v${__APP_VERSION__}`;
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  const roleLabel = (role: AdminRole) => t(`settings.role.${role}`, ROLE_BADGE[role].label);
  const categoryLabel = (category: string) => t(`settings.category.${category}`, CATEGORY_META[category]?.label || category);
  const tabLabel = (id: keyof typeof TAB_META) => t(`settings.tab.${id}`, TAB_META[id]);
  const settingLabel = (setting: SystemSetting) =>
    t(`settings.setting.${setting.settingKey}.label`, setting.label || setting.settingKey);
  const settingDescription = (setting: SystemSetting) =>
    setting.description ? t(`settings.setting.${setting.settingKey}.description`, setting.description) : '';
  const [tab, setTab] = useState<'system' | 'integrations' | 'accounts' | 'organization' | 'data' | 'backup' | 'audit' | 'notifications'>('system');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [aiConnectionStatus, setAiConnectionStatus] = useState<Partial<Record<'asset' | 'ticket', { state: 'testing' | 'success' | 'error'; message: string }>>>({});
  const [backupAudit, setBackupAudit] = useState<BackupAudit[]>([]);
  const [backupFiles, setBackupFiles] = useState<BackupFile[]>([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('ALL');
  const [auditTable, setAuditTable] = useState('ALL');
  const [auditSection, setAuditSection] = useState<'changes' | 'alerts'>('changes');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>([]);
  const [notificationEvents, setNotificationEvents] = useState<NotificationEvent[]>([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [notificationThresholdsOpen, setNotificationThresholdsOpen] = useState(false);
  const [aiTokens, setAiTokens] = useState<Array<{ provider: string; value: string; enabled: boolean }>>([]);
  const [backupToRestore, setBackupToRestore] = useState<string | null>(null);
  const [backupUpload, setBackupUpload] = useState<File | null>(null);
  const backupUploadInput = useRef<HTMLInputElement>(null);
  const [laptopBrands, setLaptopBrands] = useState<string[]>([]);

  // Account modal state
  const [accountModal, setAccountModal] = useState<{ open: boolean; editing: AdminAccount | null }>({ open: false, editing: null });
  const [form, setForm] = useState<Partial<AdminAccount>>({});
  const [formError, setFormError] = useState('');

  const canManage = currentRole === 'super_admin';
  const { authMode } = useAuth();
  const isSsoMode = authMode === 'sso';
  const canManageAccounts = canManage && !isSsoMode;
  const resolvePortalMembersUrl = () => {
    if (typeof window === 'undefined') return 'https://cybersma.org/portal.html';
    const host = window.location.hostname.toLowerCase();
    const match = host.match(/^asset-[a-z0-9-]+?\.(.+)$/);
    if (match) return `${window.location.protocol}//${match[1]}/portal.html`;
    return 'https://cybersma.org/portal.html';
  };

  useEffect(() => {
    const initial: Record<string, string> = {};
    settings.forEach(s => { initial[s.settingKey] = s.settingValue ?? ''; });
    setDraft(initial);
    try {
      const parsedBrands = JSON.parse(initial[LAPTOP_BRANDS_SETTING] || '[]');
      setLaptopBrands(Array.isArray(parsedBrands) ? parsedBrands.map(value => String(value).trim()).filter(Boolean) : []);
    } catch {
      setLaptopBrands([]);
    }
    try {
      const parsed = JSON.parse(initial.ai_agent_api_keys || '[]');
      setAiTokens(Array.isArray(parsed)
        ? parsed.map(token => typeof token === 'string' ? { provider: 'gemini', value: token, enabled: true } : { provider: token.provider || 'gemini', value: token.value, enabled: token.enabled !== false }).filter(token => token?.value)
        : []);
    } catch {
      setAiTokens([]);
    }
  }, [settings]);

  useEffect(() => {
    if (tab !== 'backup') return;
    setBackupLoading(true);
    setBackupError('');
    Promise.all([api.getBackupAudit(), api.getBackupFiles()])
      .then(([audit, files]) => {
        setBackupAudit(audit);
        setBackupFiles(files);
      })
      .catch(error => { setBackupError(error.message || t('settings.backup.error.load')); })
      .finally(() => setBackupLoading(false));
  }, [tab]);

  useEffect(() => {
    if (tab !== 'audit') return;
    setAuditLoading(true);
    setAuditError('');
    Promise.all([
      api.getAuditLogs({ page: auditPage, limit: 25, search: auditSearch, action: auditAction, table: auditTable }),
      api.getAlertEvents(100)
    ])
      .then(([result, events]) => { setAuditLogs(result.items || []); setAuditTotal(result.total || 0); setAlertEvents(events); })
      .catch(error => setAuditError(error.message || t('settings.audit.error.load')))
      .finally(() => setAuditLoading(false));
  }, [tab, auditPage, auditSearch, auditAction, auditTable]);

  useEffect(() => {
    if (tab !== 'notifications') return;
    setNotificationLoading(true);
    setNotificationError('');
    api.getNotifications()
      .then(setNotificationEvents)
      .catch(error => setNotificationError(error.message || t('settings.notification.error')))
      .finally(() => setNotificationLoading(false));
  }, [tab]);

  const filteredAccounts = accounts.filter(a => {
    return matchesSearch([a.username, a.fullName, a.email, a.role].join(' '), search);
  });

  const managedDisplaySettings = new Set([
    'organization_company_selector_enabled',
    'organization_branch_selector_enabled',
    'organization_default_company_id',
    'asset_ownership_purchased_enabled',
    'asset_ownership_rented_enabled',
    'asset_laptop_brands',
    'handover_company_name',
    'handover_company_address'
  ]);
  const groupedSettings: Record<string, SystemSetting[]> = settings.filter(s => !managedDisplaySettings.has(s.settingKey) && s.category !== 'NOTIFICATION' && s.category !== 'BACKUP' && s.category !== 'AI_AGENT' && s.category !== 'N8N' && s.category !== 'EXTERNAL_API').reduce((acc: Record<string, SystemSetting[]>, s: SystemSetting) => {
    (acc[s.category] = acc[s.category] || []).push(s);
    return acc;
  }, {});
  const selectedAiProvider = draft.ai_agent_provider
    ?? settings.find(s => s.settingKey === 'ai_agent_provider')?.settingValue
    ?? 'gemini';
  const selectedAgentProvider = (agent: 'asset' | 'ticket') =>
    draft[`${agent}_agent_provider`]
    ?? settings.find(s => s.settingKey === `${agent}_agent_provider`)?.settingValue
    ?? selectedAiProvider;
  const legacyAiSettingKeys = ['ai_agent_provider', 'ai_agent_model', 'ai_agent_base_url'];
  const aiSettings = settings.filter(s =>
    s.category === 'AI_AGENT'
    && !['ai_agent_api_keys', 'ai_agent_api_key', ...legacyAiSettingKeys].includes(s.settingKey)
    && (s.settingKey !== 'asset_agent_base_url' || ['cloudflare', 'anthropic'].includes(selectedAgentProvider('asset')))
    && (s.settingKey !== 'ticket_agent_base_url' || ['cloudflare', 'anthropic'].includes(selectedAgentProvider('ticket')))
  );
  const n8nSettings = settings
    .filter(s => s.category === 'N8N' && !['n8n_email_quota', 'n8n_webhook_base_url'].includes(s.settingKey))
    .sort((a, b) => Number(b.settingKey === 'n8n_enabled') - Number(a.settingKey === 'n8n_enabled'));
  const backupSettings = settings.filter(s => s.category === 'BACKUP' && s.settingKey !== 'auto_backup_enabled');
  const retiredNotificationSettingKeys = ['notification_warranty_expiring_enabled', 'notification_warranty_expiring_days'];
  const notificationSettings = settings.filter(s => s.category === 'NOTIFICATION' && s.settingKey !== 'notification_asset_abnormal_enabled' && !retiredNotificationSettingKeys.includes(s.settingKey));
  const notificationThresholds = notificationSettings.filter(s => ['warranty_alert_days', 'license_alert_days', 'credential_alert_days'].includes(s.settingKey));
  const notificationCadenceKeys = [
    'notification_license_expiring_days',
    'notification_credential_expiring_days',
    'notification_ticket_over_sla_repeat_days'
  ];
  const notificationCadenceSettings = notificationSettings.filter(s => notificationCadenceKeys.includes(s.settingKey));
  const notificationToggles = notificationSettings.filter(s => !['warranty_alert_days', 'license_alert_days', 'credential_alert_days', ...notificationCadenceKeys].includes(s.settingKey));
  const notificationCadenceKeyByType: Record<string, string> = {
    notification_license_expiring_enabled: 'notification_license_expiring_days',
    notification_credential_expiring_enabled: 'notification_credential_expiring_days',
    notification_ticket_over_sla_enabled: 'notification_ticket_over_sla_repeat_days'
  };
  const refreshBackups = () => {
    setBackupLoading(true);
    Promise.all([api.getBackupAudit(), api.getBackupFiles()])
      .then(([audit, files]) => { setBackupAudit(audit); setBackupFiles(files); })
      .catch(error => setBackupError(error.message || t('settings.backup.error.load')))
      .finally(() => setBackupLoading(false));
  };

  const handleBackupNow = async () => {
    setBackupLoading(true);
    setBackupError('');
    setBackupMessage('');
    try {
      const result = await api.createBackupNow();
      setBackupMessage(t('settings.backup.restored').replace('{name}', result.name));
      refreshBackups();
    } catch (error: any) {
      setBackupError(error.message || t('settings.backup.error.create'));
      setBackupLoading(false);
    }
  };

  const handleRestoreBackup = async (name: string) => {
    if (!canManage) return;
    setBackupUpload(null);
    setBackupToRestore(name);
  };

  const handleBackupUploadSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.(json|dump)$/i.test(file.name)) {
      setBackupError(t('settings.backup.error.fileType'));
      return;
    }
    setBackupError('');
    setBackupUpload(file);
    setBackupToRestore(file.name);
  };

  const confirmRestoreBackup = async () => {
    if (!backupToRestore) return;
    const name = backupToRestore;
    const upload = backupUpload;
    setBackupToRestore(null);
    setBackupUpload(null);
    setBackupLoading(true);
    setBackupError('');
    setBackupMessage('');
    try {
      const result = upload
        ? await api.restoreUploadedBackup(upload)
        : await api.restoreBackupFile(name);
      setBackupMessage(result.message);
      refreshBackups();
      onRefreshAll();
    } catch (error: any) {
      setBackupError(error.message || t('settings.backup.error.restore'));
      setBackupLoading(false);
    }
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes) return '--';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };

  const handleTestAiConnection = async (agent: 'asset' | 'ticket') => {
    setAiConnectionStatus(status => ({ ...status, [agent]: { state: 'testing', message: t('settings.ai.connectionTesting') } }));
    try {
      const result = await api.testAiProviderConnection(agent);
      setAiConnectionStatus(status => ({
        ...status,
        [agent]: { state: 'success', message: t('settings.ai.connectionSuccess').replace('{provider}', result.provider).replace('{model}', result.model) }
      }));
    } catch (error) {
      setAiConnectionStatus(status => ({
        ...status,
        [agent]: { state: 'error', message: error instanceof Error ? error.message : t('settings.ai.connectionFailed') }
      }));
    }
  };

  const handleSaveSettings = async () => {
    const milestoneDefaults: Record<string, string> = {
      notification_license_expiring_days: '30,7,1',
      notification_credential_expiring_days: '30,7,1'
    };

    const milestoneKeys = Object.keys(milestoneDefaults);
    const invalidMilestones = milestoneKeys.some(key => {
      const value = draft[key] ?? settings.find(setting => setting.settingKey === key)?.settingValue ?? milestoneDefaults[key];
      const entries = value.split(',').map(part => part.trim());
      const days = entries.map(Number);
      return days.some(day => !Number.isInteger(day) || day < 1 || day > 3650)
        || new Set(days).size !== days.length
        || days.some((day, index) => index > 0 && days[index - 1] <= day);
    });
    const ticketRepeatValue = draft.notification_ticket_over_sla_repeat_days ?? settings.find(setting => setting.settingKey === 'notification_ticket_over_sla_repeat_days')?.settingValue ?? '7';
    const ticketRepeatDays = Number(ticketRepeatValue);
    if (invalidMilestones || !/^\d+$/.test(ticketRepeatValue) || !Number.isInteger(ticketRepeatDays) || ticketRepeatDays < 0 || ticketRepeatDays > 3650) {
      setNotificationError(t('settings.notification.error.cadence'));
      return;
    }
    setNotificationError('');
    setSaving(true);
    try {
      const payloadMap = new Map<string, string>();
      for (const s of settings) {
        if (
          s.settingKey === 'ai_agent_api_keys'
          || ['n8n_email_quota', 'n8n_webhook_base_url'].includes(s.settingKey)
          || retiredNotificationSettingKeys.includes(s.settingKey)
        ) {
          continue;
        }
        payloadMap.set(
          s.settingKey,
          s.settingKey === 'auto_backup_enabled' ? 'true' : (draft[s.settingKey] ?? '')
        );
      }
      // Also include toggles / fields edited in draft even if their row has not been seeded in this workspace yet.
      for (const key of [
        'organization_company_selector_enabled',
        'organization_branch_selector_enabled',
        'asset_purchase_enabled',
        'asset_rental_enabled',
        'organization_default_company_id',
        'handover_company_name',
        'handover_company_address'
      ]) {
        if (draft[key] !== undefined) {
          payloadMap.set(key, draft[key]);
        }
      }
      const brands = Array.from(new Set(laptopBrands.map(brand => brand.trim()).filter(Boolean)));
      if (settings.some(s => s.settingKey === LAPTOP_BRANDS_SETTING) || brands.length > 0) {
        payloadMap.set(LAPTOP_BRANDS_SETTING, JSON.stringify(brands));
      }
      const serializedAiTokens = JSON.stringify(
        aiTokens.filter(token => token.value.trim()).map(token => ({
          provider: token.provider,
          value: token.value.trim(),
          enabled: token.enabled
        }))
      );
      if (settings.some(s => s.settingKey === 'ai_agent_api_keys') || aiTokens.length > 0) {
        payloadMap.set('ai_agent_api_keys', serializedAiTokens);
      }
      const payload = Array.from(payloadMap.entries()).map(([settingKey, settingValue]) => ({
        settingKey,
        settingValue
      }));
      await onSaveSettings(payload);
      setSaveMessage(t('settings.settingsSaved'));
      window.setTimeout(() => setSaveMessage(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const openAccountModal = (account: AdminAccount | null) => {
    setFormError('');
    setForm(account ? { ...account } : { role: 'user', status: 'ACTIVE' });
    setAccountModal({ open: true, editing: account });
  };

  const handleSubmitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSsoMode && accountModal.editing) {
      if (form.role === 'admin' && !form.companyId) { setFormError(t('settings.accounts.error.company')); return; }
      try {
        if (onUpdateAccountPermissions) {
          await onUpdateAccountPermissions(accountModal.editing.id, {
            role: form.role,
            companyId: form.role === 'admin' ? (form.companyId || null) : null,
            status: form.status,
            notes: form.notes
          });
        }
        setAccountModal({ open: false, editing: null });
      } catch (err: any) {
        setFormError(err.message || t('settings.account.error.save'));
      }
      return;
    }
    if (!form.username?.trim()) { setFormError(t('settings.account.error.username')); return; }
    if (!form.fullName?.trim()) { setFormError(t('settings.account.error.fullName')); return; }
    if (form.role === 'admin' && !form.companyId) { setFormError(t('settings.accounts.error.company')); return; }
    const pwd = (form as any).password as string | undefined;
    if (!accountModal.editing && (!pwd || pwd.length < 6)) {
      setFormError(t('settings.account.error.passwordRequired'));
      return;
    }
    if (accountModal.editing && pwd && pwd.length < 6) {
      setFormError(t('settings.account.error.passwordShort'));
      return;
    }
    try {
      await onSaveAccount(form, accountModal.editing?.id);
      setAccountModal({ open: false, editing: null });
    } catch (err: any) {
      setFormError(err.message || t('settings.account.error.save'));
    }
  };

  return (
    <div className="space-y-5">
      <ConfirmModal
        isOpen={!!backupToRestore}
        title={t('settings.backup.confirmTitle')}
        message={t('settings.backup.confirmMessage').replace('{name}', backupToRestore || '')}
        confirmLabel="Restore"
        onClose={() => { setBackupToRestore(null); setBackupUpload(null); }}
        onConfirm={confirmRestoreBackup}
      />
      {/* Header */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-slate-100 rounded-xl text-slate-700 flex items-center justify-center border border-slate-200">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800">{tabLabel(tab)}</h2>
            <p className="mt-1 text-xs text-slate-500">{t('settings.version')}: <span className="font-semibold text-slate-700">{displayVersion}</span></p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-8 gap-2 p-1 bg-slate-100 rounded-xl">
        {[
          { id: 'system', label: t('settings.tab.system.full'), icon: <SlidersHorizontal className="w-4 h-4" /> },
          { id: 'integrations', label: tabLabel('integrations'), icon: <Bot className="w-4 h-4" /> },
          { id: 'organization', label: t('settings.tab.organization.full'), icon: <Settings className="w-4 h-4" /> },
          { id: 'data', label: tabLabel('data'), icon: <FileSpreadsheet className="w-4 h-4" /> },
          { id: 'backup', label: tabLabel('backup'), icon: <Database className="w-4 h-4" /> },
          { id: 'accounts', label: `${tabLabel('accounts')} (${accounts.length})`, icon: <UserCog className="w-4 h-4" /> },
          { id: 'audit', label: tabLabel('audit'), icon: <ListChecks className="w-4 h-4" /> },
          { id: 'notifications', label: tabLabel('notifications'), icon: <Bell className="w-4 h-4" /> },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold rounded-lg transition-colors ${
              tab === t.id ? 'bg-white text-[#B85B00] shadow-sm ring-1 ring-[#F6821F]/25' : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      <div className="min-w-0 xl:h-[calc(60vh+150px)] xl:overflow-y-auto">
      {tab === 'organization' && (
        <OrganizationSettings
          companies={companies}
          sites={sites}
          departments={departments}
          canManage={canManage}
          defaultCompanyId={defaultCompanyId}
          onSaveDefaultCompany={companyId => onSaveSettings([{ settingKey: 'organization_default_company_id', settingValue: companyId }])}
          onSaveCompany={onSaveCompany}
          onDeleteCompany={onDeleteCompany}
          onSaveSite={onSaveSite}
          onDeleteSite={onDeleteSite}
          onSaveDepartment={onSaveDepartment}
          onDeleteDepartment={onDeleteDepartment}
        />
      )}

      {tab === 'data' && (
        <div className="space-y-4">
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">{t('settings.excel.loading')}</div>}>
            <ExcelHubView
              onRefreshAll={onRefreshAll}
              companies={companies}
              departments={departments}
              defaultCompanyId={defaultCompanyId}
            />
          </Suspense>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-4">
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Database className="w-4 h-4 text-blue-600" />{t('settings.backup.database')}</h3>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canManage && <>
                  <input ref={backupUploadInput} type="file" accept=".json,.dump" onChange={handleBackupUploadSelection} className="hidden" />
                  <button onClick={() => backupUploadInput.current?.click()} disabled={backupLoading} className="inline-flex items-center justify-center gap-2 px-3 py-2 border border-slate-200 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-50 disabled:opacity-50"><Upload className="w-3.5 h-3.5" /> {t('settings.backup.restoreFile')}</button>
                </>}
                {canManage && <button onClick={handleBackupNow} disabled={backupLoading} className="inline-flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 disabled:opacity-50"><Download className="w-3.5 h-3.5" /> {t('settings.backup.backupNow')}</button>}
                <button onClick={refreshBackups} disabled={backupLoading} className="inline-flex items-center justify-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`w-3.5 h-3.5 ${backupLoading ? 'animate-spin' : ''}`} /> {t('settings.refresh')}</button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
              {backupSettings.map(s => (
                <label key={s.id} className="border border-slate-200 rounded-lg p-3">
                  <span className="block text-xs font-bold text-slate-700 mb-2">{settingLabel(s)}</span>
                {s.settingKey === 'backup_time' ? (
                  <input type="time" disabled={!canManage} value={draft[s.settingKey] ?? s.settingValue ?? '22:00'} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50" />
                ) : s.settingKey === 'auto_backup_enabled' ? (
                  <select disabled value="true" className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50">
                    <option value="true">{t('settings.backup.option.auto')}</option>
                  </select>
                ) : (
                  <select disabled={!canManage} value={draft[s.settingKey] ?? s.settingValue} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50">
                    {s.settingKey === 'asset_restore_enabled' ? <><option value="true">{t('settings.backup.option.enabled')}</option><option value="false">{t('settings.backup.option.disabled')}</option></> : <><option value="daily">{t('settings.backup.option.daily')}</option><option value="weekly">{t('settings.backup.option.weekly')}</option></>}
                  </select>
                )}
              </label>
              ))}
            </div>
            {canManage && <div className="flex justify-end"><button onClick={handleSaveSettings} disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold"><Save className="w-4 h-4" />{saving ? t('settings.saving') : t('settings.backup.save')}</button></div>}
          </section>
          {backupError && <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{backupError}</div>}
          {backupMessage && <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-700">{backupMessage}</div>}
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><HardDrive className="w-4 h-4 text-blue-600" />{t('settings.backup.files')}</h3><span className="text-xs text-slate-400">{backupFiles.length} file</span></div>
            {backupFiles.length === 0 ? <div className="p-4 text-xs text-slate-500">{t('settings.backup.noFiles')}</div> : (
              <div className="divide-y divide-slate-100">
                {backupFiles.map(file => (
                  <div key={file.name} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-700">{file.name}</div>
                      <div className="text-[11px] text-slate-400 mt-1">{formatBytes(file.sizeBytes)} · {new Date(file.modifiedAt).toLocaleString(locale)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => api.downloadBackupFile(file.name).catch(error => setBackupError(error.message))} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-blue-600 hover:bg-blue-50">
                        <Download className="w-3.5 h-3.5" /> {t('settings.download')}
                      </button>
                      {canManage && <button onClick={() => handleRestoreBackup(file.name)} disabled={backupLoading} className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-amber-200 rounded-lg text-xs font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-50">Restore</button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Clock3 className="w-4 h-4 text-blue-600" />{t('settings.backup.history')}</h3>
              <span className="text-xs text-slate-400">{backupAudit.length} {t('settings.backup.count')}</span>
            </div>
            {backupAudit.length === 0 ? <div className="p-4 text-xs text-slate-500">{t('settings.backup.noHistory')}</div> : (
              <div className="divide-y divide-slate-100">{backupAudit.map(item => (
                <div key={item.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2"><span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full font-bold ${item.status === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700' : item.status === 'FAILED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{item.status === 'SUCCESS' && <CheckCircle2 className="w-3 h-3" />}{item.status}</span><span className="text-slate-600">{new Date(item.startedAt).toLocaleString(locale)}</span></div>
                  <span className="text-slate-400">{formatBytes(item.sizeBytes)} · {item.backupFile?.split('/').pop() || item.errorMessage || '--'}</span>
                </div>
              ))}</div>
            )}
          </section>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="space-y-4">
          {!canManage && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{t('settings.integrations.permission')}</span>
            </div>
          )}
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
              <Bot className="w-4 h-4 text-slate-500" />
              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">n8n Webhooks</h3>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {n8nSettings.map(s => (
                <div key={s.id} className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{settingLabel(s)}</div>
                    {settingDescription(s) && <div className="text-[11px] text-slate-400 mt-1">{settingDescription(s)}</div>}
                  </div>
                  <div className="md:col-span-2">
                    {s.settingKey === 'n8n_enabled' ? (
                      <select disabled={!canManage} value={draft[s.settingKey] ?? s.settingValue} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full md:w-64 p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50">
                        <option value="true">{t('settings.integrations.enabled')}</option>
                        <option value="false">{t('settings.integrations.disabled')}</option>
                      </select>
                    ) : (
                      <input disabled={!canManage} value={draft[s.settingKey] ?? s.settingValue} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold font-mono disabled:bg-slate-50" />
                    )}
                  </div>
                </div>
              ))}
            </div>
            {canManage && <div className="p-4 border-t border-slate-100 flex justify-end"><button onClick={handleSaveSettings} disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold"><Save className="w-4 h-4" />{saving ? t('settings.saving') : t('settings.saveWebhook')}</button></div>}
          </section>
        </div>
      )}

      {/* TAB: SYSTEM SETTINGS */}
      {tab === 'system' && (
        <div className="space-y-4">
          {!canManage && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{t('settings.system.permission')}</span>
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">{t('settings.system.scope')}</h3>
              <p className="text-[11px] text-slate-400 mt-1">{t('settings.system.scopeDescription')}</p>
            </div>
            <div className="p-4 space-y-4">
              {[
                ['organization_company_selector_enabled', t('settings.system.companySelector')],
                ['organization_branch_selector_enabled', t('settings.system.branchSelector')],
                ['asset_ownership_purchased_enabled', t('settings.system.purchased')],
                ['asset_ownership_rented_enabled', t('settings.system.rented')]
              ].map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    disabled={!canManage || (key === 'asset_ownership_purchased_enabled' && (draft.asset_ownership_rented_enabled ?? 'true') === 'false') || (key === 'asset_ownership_rented_enabled' && (draft.asset_ownership_purchased_enabled ?? 'true') === 'false')}
                    checked={(draft[key] ?? 'true') === 'true'}
                    onChange={event => setDraft(current => ({ ...current, [key]: event.target.checked ? 'true' : 'false' }))}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
              <Bot className="w-4 h-4 text-slate-500" />
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">{t('settings.ai.title')}</h3>
            </div>
            <div className="p-4 space-y-4">
              <p className="text-[11px] text-slate-400">{t('settings.ai.testConnectionHint')}</p>
              {aiSettings.map(s => (
                <div key={s.id} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{settingLabel(s)}</div>
                    {settingDescription(s) && <div className="text-[11px] text-slate-400 mt-1">{settingDescription(s)}</div>}
                  </div>
                  <div className="md:col-span-2">
                    {s.settingKey === 'asset_agent_provider' || s.settingKey === 'ticket_agent_provider' ? (
                      (() => {
                        const agent = s.settingKey.startsWith('asset_') ? 'asset' : 'ticket';
                        const modelKey = `${agent}_agent_model`;
                        const connection = aiConnectionStatus[agent];
                        return <>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              disabled={!canManage}
                              value={draft[s.settingKey] ?? s.settingValue}
                              onChange={event => {
                                const nextProvider = PROVIDER_MODELS[event.target.value] ? event.target.value : 'gemini';
                                setDraft(current => ({ ...current, [s.settingKey]: nextProvider, [modelKey]: PROVIDER_MODELS[nextProvider][0].value }));
                                setAiConnectionStatus(current => ({ ...current, [agent]: undefined }));
                              }}
                              className="w-full md:w-64 p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50"
                            >
                              <option value="gemini">Google Gemini</option>
                              <option value="openai">OpenAI</option>
                              <option value="deepseek">DeepSeek</option>
                              <option value="openrouter">OpenRouter</option>
                              <option value="cloudflare">Cloudflare Workers AI</option>
                              <option value="anthropic">Anthropic</option>
                            </select>
                            {canManage && (
                              <button
                                type="button"
                                disabled={connection?.state === 'testing'}
                                onClick={() => handleTestAiConnection(agent)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 border border-indigo-200 rounded-lg text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${connection?.state === 'testing' ? 'animate-spin' : ''}`} />
                                {t('settings.ai.testConnection')}
                              </button>
                            )}
                          </div>
                          {connection && (
                            <div className={`mt-2 text-[11px] ${connection.state === 'error' ? 'text-rose-600' : connection.state === 'success' ? 'text-emerald-700' : 'text-slate-500'}`}>
                              {connection.message}
                            </div>
                          )}
                        </>;
                      })()
                    ) : s.settingKey === 'asset_agent_base_url' || s.settingKey === 'ticket_agent_base_url' ? (
                      <input
                        disabled={!canManage}
                        value={draft[s.settingKey] ?? ''}
                        onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))}
                        className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono disabled:bg-slate-50"
                        placeholder={selectedAgentProvider(s.settingKey.startsWith('asset_') ? 'asset' : 'ticket') === 'anthropic' ? 'https://xai247.xyz/v1' : 'https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1'}
                      />
                    ) : s.settingKey === 'asset_agent_model' || s.settingKey === 'ticket_agent_model' ? (
                      <div className="flex gap-2">
                        {(() => {
                          const agent = s.settingKey.startsWith('asset_') ? 'asset' : 'ticket';
                          const provider = selectedAgentProvider(agent);
                          const modelOptions = PROVIDER_MODELS[provider] || PROVIDER_MODELS.gemini;
                          const selectedModel = draft[s.settingKey] ?? s.settingValue;
                          const isKnownModel = modelOptions.some(option => option.value === selectedModel);
                          return <>
                        <select
                          disabled={!canManage}
                          value={isKnownModel ? selectedModel : '__custom__'}
                          onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value === '__custom__' ? '' : e.target.value }))}
                          className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50"
                        >
                          {modelOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                          <option value="__custom__">{t('settings.model.custom')}</option>
                        </select>
                        {!isKnownModel && (
                          <input disabled={!canManage} value={draft[s.settingKey] ?? ''} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50" placeholder={t('settings.model.customName')} />
                        )}
                          </>;
                        })()}
                      </div>
                    ) : (
                      <select disabled={!canManage} value={draft[s.settingKey] ?? s.settingValue} onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))} className="w-full md:w-64 p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50">
                        <option value="true">{t('settings.integrations.enabled')}</option>
                        <option value="false">{t('settings.integrations.disabled')}</option>
                      </select>
                    )}
                  </div>
                </div>
              ))}
              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{t('settings.integrations.apiTokens')}</div>
                    <div className="text-[11px] text-slate-400">{t('settings.integrations.tokenDescription')}</div>
                  </div>
                  {canManage && <button onClick={() => setAiTokens(tokens => [...tokens, { provider: selectedAgentProvider('asset'), value: '', enabled: true }])} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-blue-200 rounded-lg text-[11px] font-bold text-blue-600 hover:bg-blue-50"><Plus className="w-3.5 h-3.5" /> {t('settings.integrations.addToken')}</button>}
                </div>
                <div className="space-y-2">
                  {aiTokens.map((token, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <select disabled={!canManage} value={token.provider} onChange={e => setAiTokens(tokens => tokens.map((item, i) => i === index ? { ...item, provider: e.target.value } : item))} className="w-36 p-2 border border-slate-300 rounded-lg text-[11px] font-semibold disabled:bg-slate-50"><option value="gemini">Gemini</option><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option><option value="openrouter">OpenRouter</option><option value="cloudflare">Cloudflare</option><option value="anthropic">Anthropic</option></select>
                      <input type="password" disabled={!canManage} value={token.value} onChange={e => setAiTokens(tokens => tokens.map((item, i) => i === index ? { ...item, value: e.target.value } : item))} className="min-w-0 flex-1 p-2 border border-slate-300 rounded-lg text-xs font-mono disabled:bg-slate-50" placeholder={`API token #${index + 1}`} />
                      <button disabled={!canManage} onClick={() => setAiTokens(tokens => tokens.map((item, i) => i === index ? { ...item, enabled: !item.enabled } : item))} className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${token.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{token.enabled ? t('settings.integrations.enabled') : t('settings.integrations.disabled')}</button>
                      <button disabled={!canManage || index === 0} onClick={() => setAiTokens(tokens => { const next = [...tokens]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} className="px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-500 disabled:opacity-40">{t('settings.integrations.up')}</button>
                      <button disabled={!canManage || index === aiTokens.length - 1} onClick={() => setAiTokens(tokens => { const next = [...tokens]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return next; })} className="px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-500 disabled:opacity-40">{t('settings.integrations.down')}</button>
                      <button disabled={!canManage} onClick={() => setAiTokens(tokens => tokens.filter((_, i) => i !== index))} className="p-1.5 border border-rose-200 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40" title={t('settings.integrations.deleteToken')}><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                  {aiTokens.length === 0 && <div className="text-xs text-slate-400">{t('settings.integrations.noTokens')}</div>}
                </div>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500" />
              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">{t('settings.handover.title')}</h3>
                <p className="text-[11px] text-slate-400">{t('settings.handover.desc')}</p>
              </div>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                <div className="md:col-span-1 text-xs font-bold text-slate-800">{t('settings.handover.companyName')}</div>
                <div className="md:col-span-2">
                  <input
                    type="text"
                    disabled={!canManage}
                    value={draft.handover_company_name ?? ''}
                    onChange={e => setDraft(d => ({ ...d, handover_company_name: e.target.value }))}
                    placeholder={t('settings.handover.companyNamePlaceholder')}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                <div className="md:col-span-1 text-xs font-bold text-slate-800 pt-2">{t('settings.handover.companyAddress')}</div>
                <div className="md:col-span-2">
                  <textarea
                    rows={2}
                    disabled={!canManage}
                    value={draft.handover_company_address ?? ''}
                    onChange={e => setDraft(d => ({ ...d, handover_company_address: e.target.value }))}
                    placeholder={t('settings.handover.companyAddressPlaceholder')}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
            </div>
          </div>
          {Object.keys(groupedSettings).map(category => {
            const items = groupedSettings[category];
            return (
            <div key={category} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                <span className="text-slate-500">{CATEGORY_META[category]?.icon || <Settings className="w-4 h-4" />}</span>
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                  {categoryLabel(category)}
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {items.map(s => (
                  <div key={s.id} className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                    <div className="md:col-span-1">
                      <div className="text-xs font-bold text-slate-800">{settingLabel(s)}</div>
                    </div>
                    <div className="md:col-span-2">
                      {s.settingValue === 'true' || s.settingValue === 'false' ? (
                        <select
                          disabled={!canManage}
                          value={draft[s.settingKey] ?? s.settingValue}
                          onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))}
                          className="w-full md:w-64 p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
                        >
                          <option value="true">{t('settings.integrations.enabled')} (true)</option>
                          <option value="false">{t('settings.integrations.disabled')} (false)</option>
                        </select>
                      ) : (
                        <input
                          type={s.settingKey === 'ai_agent_api_key' ? 'password' : 'text'}
                          disabled={!canManage}
                          value={draft[s.settingKey] ?? ''}
                          onChange={e => setDraft(d => ({ ...d, [s.settingKey]: e.target.value }))}
                          className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            );
          })}
          {canManage && (
            <div className="flex items-center justify-end gap-3">
              {saveMessage && <span className="text-xs font-semibold text-emerald-600">{t('settings.settingsSaved')}</span>}
              <button
                onClick={handleSaveSettings}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-sm shadow-blue-200"
              >
                <Save className="w-4 h-4" />{saving ? t('settings.saving') : t('settings.save')}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          <div role="tablist" aria-label={t('settings.tab.audit')} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              id="audit-changes-tab"
              type="button"
              role="tab"
              aria-selected={auditSection === 'changes'}
              aria-controls="audit-changes-panel"
              onClick={() => setAuditSection('changes')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold transition-colors ${
                auditSection === 'changes' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
              }`}
            >
              <ListChecks className="h-4 w-4" />{t('settings.audit.title')}
            </button>
            <button
              id="audit-alerts-tab"
              type="button"
              role="tab"
              aria-selected={auditSection === 'alerts'}
              aria-controls="audit-alerts-panel"
              onClick={() => setAuditSection('alerts')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold transition-colors ${
                auditSection === 'alerts' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
              }`}
            >
              <Bell className="h-4 w-4" />{t('settings.alertHistory')}
            </button>
          </div>
          {auditSection === 'changes' && (
          <div id="audit-changes-panel" role="tabpanel" aria-labelledby="audit-changes-tab" className="space-y-4">
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><ListChecks className="w-4 h-4 text-blue-600" />{t('settings.audit.title')}</h3>
                <p className="text-xs text-slate-500 mt-1">{t('settings.audit.description')}</p>
              </div>
              <span className="text-xs text-slate-400">{auditTotal.toLocaleString(locale)} {t('settings.audit.records')}</span>
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-2">
              <div className="relative md:col-span-2"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={auditSearch} onChange={e => { setAuditPage(1); setAuditSearch(e.target.value); }} placeholder={t('settings.audit.search')} className="w-full pl-9 pr-3 py-2 text-xs bg-slate-100 border-none rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
              <select value={auditAction} onChange={e => { setAuditPage(1); setAuditAction(e.target.value); }} className="p-2 text-xs border border-slate-200 rounded-lg"><option value="ALL">{t('settings.audit.allActions')}</option><option value="CREATE">{t('settings.audit.create')}</option><option value="UPDATE">{t('settings.audit.update')}</option><option value="DELETE">{t('settings.audit.delete')}</option><option value="ARCHIVE">{t('settings.audit.archive')}</option><option value="RESTORE">{t('settings.audit.restore')}</option></select>
              <select value={auditTable} onChange={e => { setAuditPage(1); setAuditTable(e.target.value); }} className="p-2 text-xs border border-slate-200 rounded-lg"><option value="ALL">{t('settings.audit.allData')}</option><option value="laptops">{t('excel.table.laptops')}</option><option value="desktop_pcs">{t('excel.table.pcs')}</option><option value="monitors">{t('excel.table.monitors')}</option><option value="users">{t('excel.table.users')}</option><option value="network_devices">{t('excel.table.networkDevices')}</option><option value="software_licenses">Licenses</option><option value="third_party_vendors">{t('excel.table.vendors')}</option><option value="password_credentials">{t('excel.table.credentials')}</option><option value="mailing_lists">{t('settings.audit.table.mailingLists')}</option><option value="mailing_list_members">{t('settings.audit.table.mailingMembers')}</option><option value="mailing_external_emails">{t('settings.audit.table.externalEmails')}</option></select>
            </div>
          </section>
          {auditError && <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{auditError}</div>}
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead className="bg-slate-50 border-b border-slate-200"><tr className="text-[11px] uppercase font-bold text-slate-500"><th className="px-4 py-3">{t('settings.audit.time')}</th><th className="px-4 py-3">{t('settings.audit.action')}</th><th className="px-4 py-3">{t('settings.audit.data')}</th><th className="px-4 py-3">{t('settings.audit.details')}</th><th className="px-4 py-3">{t('settings.audit.performedBy')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {auditLoading ? <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">{t('settings.audit.loading')}</td></tr> : auditLogs.length ? auditLogs.map(log => <tr key={log.id} className="hover:bg-slate-50"><td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString(locale)}</td><td className="px-4 py-3"><span className={`inline-flex px-2 py-1 rounded-full text-[10px] font-bold ${log.action === 'DELETE' ? 'bg-rose-50 text-rose-700' : log.action === 'CREATE' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>{log.action}</span></td><td className="px-4 py-3 text-xs font-mono text-slate-600">{log.tableName}<br /><span className="text-slate-400">{log.recordId || '--'}</span></td><td className="px-4 py-3 text-xs text-slate-700">{log.details}</td><td className="px-4 py-3 text-xs font-semibold text-slate-600">{log.performedBy || '--'}</td></tr>) : <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">{t('settings.audit.noResults')}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500"><span>{t('settings.audit.pagination').replace('{current}', auditPage.toLocaleString(locale)).replace('{total}', Math.max(1, Math.ceil(auditTotal / 25)).toLocaleString(locale))}</span><div className="flex gap-2"><button disabled={auditPage <= 1 || auditLoading} onClick={() => setAuditPage(page => page - 1)} className="px-3 py-1.5 border border-slate-200 rounded-lg font-semibold disabled:opacity-40">{t('settings.previous')}</button><button disabled={auditPage >= Math.ceil(auditTotal / 25) || auditLoading} onClick={() => setAuditPage(page => page + 1)} className="px-3 py-1.5 border border-slate-200 rounded-lg font-semibold disabled:opacity-40">{t('settings.next')}</button></div></div>
          </section>
          </div>
          )}
          {auditSection === 'alerts' && (
          <section id="audit-alerts-panel" role="tabpanel" aria-labelledby="audit-alerts-tab" className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-bold text-slate-800">{t('settings.alertHistory')}</h3><p className="mt-1 text-xs text-slate-500">{t('settings.alertHistoryDescription')}</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead className="bg-slate-50 border-b border-slate-200"><tr className="text-[11px] font-bold uppercase text-slate-500"><th className="px-4 py-3">{t('settings.audit.time')}</th><th className="px-4 py-3">{t('settings.alert.category')}</th><th className="px-4 py-3">{t('settings.alert.alert')}</th><th className="px-4 py-3">{t('settings.alert.source')}</th><th className="px-4 py-3">{t('settings.alert.status')}</th></tr></thead><tbody className="divide-y divide-slate-100">{alertEvents.length ? alertEvents.map(event => <tr key={event.id} className="hover:bg-slate-50"><td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(event.detectedAt).toLocaleString(locale)}</td><td className="px-4 py-3 text-xs font-semibold text-slate-600">{t(`systemAlert.category.${event.category}`, event.category)} / {getSystemAlertTitle(event.alertType, event.alertType, t)}</td><td className="px-4 py-3 text-xs text-slate-700"><div className="font-bold">{getSystemAlertTitle(event.alertType, event.title, t)}</div><details className="mt-1 text-slate-500"><summary className="cursor-pointer">{t('dashboard.systemAlert.showTechnicalDetails')}</summary><p className="mt-1 break-words">{event.message}</p></details></td><td className="px-4 py-3 text-xs font-mono text-slate-600">{event.source}</td><td className="px-4 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ${event.status === 'OPEN' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{t(`systemAlert.status.${event.status}`, event.status)}</span></td></tr>) : <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">{t('settings.alert.noHistory')}</td></tr>}</tbody></table></div>
          </section>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-4">
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><SlidersHorizontal className="w-4 h-4 text-blue-600" />{t('settings.notification.types')}</h3>
                <p className="text-xs text-slate-500 mt-1">{t('settings.notification.description')}</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setNotificationThresholdsOpen(open => !open)} title={t('settings.notification.thresholds')} aria-label={t('settings.notification.thresholds')} className={`p-2 rounded-lg border ${notificationThresholdsOpen ? 'border-blue-300 bg-blue-50 text-blue-600' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                {canManage && <button onClick={handleSaveSettings} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 disabled:opacity-50"><Save className="w-3.5 h-3.5" />{saving ? t('settings.saving') : t('settings.save')}</button>}
              </div>
            </div>
            {notificationThresholdsOpen && <div className="mb-4">
              <div className="text-xs font-bold text-slate-700 mb-2">{t('settings.alert.thresholds')}</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {notificationThresholds.map(setting => (
                  <label key={setting.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-3">
                    <span><span className="block text-xs font-bold text-slate-800">{t(`settings.alert.${setting.settingKey === 'warranty_alert_days' ? 'warranty' : setting.settingKey === 'license_alert_days' ? 'license' : 'credential'}`)}</span><span className="block mt-1 text-[11px] text-slate-400">{t('settings.alert.daysBefore')}</span></span>
                    <div className="flex items-center gap-2 shrink-0"><input type="number" min="1" max="3650" disabled={!canManage} value={draft[setting.settingKey] ?? setting.settingValue} onChange={event => setDraft(current => ({ ...current, [setting.settingKey]: event.target.value }))} className="w-16 p-2 text-center border border-slate-300 rounded-lg text-xs font-bold disabled:bg-slate-50" /><span className="text-xs text-slate-500">{t('settings.alert.days')}</span></div>
                  </label>
                ))}
              </div>
            </div>}
            <div>
              <div className="text-xs font-bold text-slate-700 mb-1">{t('settings.notification.allowedTypes')}</div>
              <p className="text-[11px] text-slate-500 mb-2">{t('settings.notification.cadenceDescription')}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {notificationToggles.map(setting => {
                  const cadenceKey = notificationCadenceKeyByType[setting.settingKey];
                  const cadenceSetting = notificationCadenceSettings.find(item => item.settingKey === cadenceKey);
                  const isTicketCadence = cadenceKey === 'notification_ticket_over_sla_repeat_days';
                  return (
                    <div key={setting.id} className="rounded-lg border border-slate-200 px-3 py-2.5">
                      <label className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-slate-800">{settingLabel(setting)}</span>
                        <input type="checkbox" disabled={!canManage} checked={(draft[setting.settingKey] ?? setting.settingValue) !== 'false'} onChange={event => setDraft(current => ({ ...current, [setting.settingKey]: event.target.checked ? 'true' : 'false' }))} className="h-4 w-4 accent-blue-600 shrink-0" />
                      </label>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                        <span className="text-[11px] text-slate-500">
                          {cadenceSetting ? settingLabel(cadenceSetting) : t('settings.notification.backupCadenceShort')}
                        </span>
                        {cadenceSetting ? (
                          <input
                            type={isTicketCadence ? 'number' : 'text'}
                            min={isTicketCadence ? 0 : undefined}
                            max={3650}
                            inputMode={isTicketCadence ? 'numeric' : 'text'}
                            aria-label={settingLabel(cadenceSetting)}
                            title={settingDescription(cadenceSetting)}
                            disabled={!canManage}
                            value={draft[cadenceSetting.settingKey] ?? cadenceSetting.settingValue}
                            onChange={event => {
                              setNotificationError('');
                              setDraft(current => ({ ...current, [cadenceSetting.settingKey]: event.target.value }));
                            }}
                            className="w-32 p-1.5 border border-slate-300 rounded-lg text-xs font-semibold disabled:bg-slate-50"
                          />
                        ) : <span className="text-[11px] font-semibold text-slate-600">{t('settings.notification.oncePerFailure')}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {saveMessage && <div className="mt-3 text-xs font-semibold text-emerald-600">{saveMessage}</div>}
          </section>
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Bell className="w-4 h-4 text-blue-600" />{t('settings.notification.history')}</h3>
                <p className="text-xs text-slate-500 mt-1">{t('settings.notification.historyDescription')}</p>
              </div>
              <button onClick={() => { setNotificationLoading(true); api.getNotifications().then(setNotificationEvents).catch(error => setNotificationError(error.message || t('settings.notification.error'))).finally(() => setNotificationLoading(false)); }} disabled={notificationLoading} className="inline-flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`w-3.5 h-3.5 ${notificationLoading ? 'animate-spin' : ''}`} /> {t('settings.refresh')}</button>
            </div>
          </section>
          {notificationError && <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{notificationError}</div>}
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead className="bg-slate-50 border-b border-slate-200"><tr className="text-[11px] uppercase font-bold text-slate-500"><th className="px-4 py-3">{t('settings.notification.time')}</th><th className="px-4 py-3">{t('settings.notification.type')}</th><th className="px-4 py-3">{t('settings.notification.message')}</th><th className="px-4 py-3">{t('settings.alert.source')}</th><th className="px-4 py-3">{t('settings.notification.fingerprint')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {notificationLoading ? <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">{t('settings.notification.loading')}</td></tr> : notificationEvents.length ? notificationEvents.map(event => <tr key={event.id} className="hover:bg-slate-50 align-top"><td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(event.deliveredAt).toLocaleString(locale)}</td><td className="px-4 py-3"><span className={`inline-flex px-2 py-1 rounded-full text-[10px] font-bold ${event.payload?.severity === 'critical' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{event.notificationType}</span></td><td className="px-4 py-3 text-xs text-slate-700"><div className="font-bold">{event.payload?.title || event.notificationType}</div><div className="mt-1 text-slate-500">{event.payload?.message || t('settings.notification.noContent')}</div></td><td className="px-4 py-3 text-xs font-mono text-slate-600">{event.payload?.source || '--'}</td><td className="px-4 py-3 text-[10px] font-mono text-slate-400 max-w-[220px] break-all">{event.fingerprint}</td></tr>) : <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">{t('settings.notification.noHistory')}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB: ADMIN ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="space-y-4">
          {isSsoMode && (
            <div className="rounded-xl border border-[#F3C08E]/80 bg-gradient-to-br from-white via-[#FFFBF7] to-[#FFF2E2] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#F6821F] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-[#B85B00]">{t('settings.accounts.ssoManagedTitle')}</div>
                  <p className="text-[11px] text-slate-600 mt-0.5">{t('settings.accounts.ssoManagedDesc')}</p>
                </div>
              </div>
              <a
                href={resolvePortalMembersUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F6821F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#D96812] shrink-0 transition"
              >
                {t('settings.accounts.openPortal')}
              </a>
            </div>
          )}

          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t('settings.accounts.search')}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 border-none rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F6821F]"
              />
            </div>
            {canManageAccounts && (
              <button
                onClick={() => openAccountModal(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F6821F] hover:bg-[#D96812] text-white rounded-lg text-xs font-bold shadow-sm shadow-orange-200"
              >
                <Plus className="w-4 h-4" /> {t('settings.accounts.add')}
              </button>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-[11px] uppercase font-bold text-slate-500">
                    <th className="px-4 py-3">{t('settings.accounts.username')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.fullName')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.emailPhone')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.level')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.company')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.status')}</th>
                    <th className="px-4 py-3">{t('settings.accounts.lastLogin')}</th>
                    <th className="px-4 py-3 text-right">{t('settings.accounts.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAccounts.length > 0 ? filteredAccounts.map(a => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">{a.username}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{a.fullName}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>{a.email || '--'}</div>
                        {a.phone && <div className="text-slate-400 font-mono text-[11px]">{a.phone}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[10px] font-bold ${ROLE_BADGE[a.role].className}`}>
                          {ROLE_BADGE[a.role].icon}{roleLabel(a.role)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {a.role === 'admin' ? companies.find(company => company.id === a.companyId)?.name || '--' : '--'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-[10px] font-bold ${a.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {a.status === 'ACTIVE' ? t('settings.accounts.active') : t('settings.accounts.inactive')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 font-mono">
                        {a.lastLogin ? new Date(a.lastLogin).toLocaleString(locale) : '--'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManageAccounts ? (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openAccountModal(a)}
                              title={t('settings.accounts.edit')}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onDeleteAccount(a.id)}
                              title={t('settings.accounts.delete')}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : canManage && isSsoMode ? (
                          <button
                            onClick={() => openAccountModal(a)}
                            title={t('settings.accounts.managePermissions')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#B85B00] bg-[#FFF4E8] hover:bg-[#FFE6CC] border border-[#F3C08E]/80 rounded-lg transition-colors"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            {t('settings.accounts.managePermissions')}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            {isSsoMode ? t('settings.accounts.ssoManagedBadge') : t('settings.accounts.readOnly')}
                          </span>
                        )}
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">{t('settings.accounts.noResults')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 text-xs text-slate-500 flex justify-between">
              <span>{t('settings.accounts.showing')} <strong>{filteredAccounts.length.toLocaleString(locale)}</strong> {t('settings.accounts.of')} <strong>{accounts.length.toLocaleString(locale)}</strong> {t('settings.accounts.countSuffix')}</span>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* ACCOUNT MODAL */}
      {(canManageAccounts || (canManage && isSsoMode && accountModal.editing)) && accountModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center border border-orange-100">
                  {isSsoMode ? <Shield className="w-5 h-5 text-[#F6821F]" /> : <UserCog className="w-5 h-5 text-blue-600" />}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    {isSsoMode
                      ? t('settings.accounts.permissionsTitle')
                      : (accountModal.editing ? t('settings.accounts.editTitle') : t('settings.accounts.addTitle'))}
                  </h3>
                  <p className="text-xs text-slate-500">{t('settings.accounts.permissionsDescription')}</p>
                </div>
              </div>
              <button onClick={() => setAccountModal({ open: false, editing: null })} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAccount} className="min-h-0 flex-1 space-y-3 overflow-y-auto">
              {isSsoMode && accountModal.editing && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{accountModal.editing.fullName || accountModal.editing.username}</div>
                    <div className="text-[11px] text-slate-500 truncate">{accountModal.editing.email || '--'} · <span className="font-mono">{accountModal.editing.username}</span></div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-[#B85B00]">
                    <Lock className="w-3 h-3" /> Portal SSO
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!isSsoMode && (
                  <>
                <label className="text-xs font-semibold text-slate-700">
                  {t('settings.accounts.username')} *
                  <input
                    value={form.username || ''}
                    onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                    placeholder="e.g. admin.it"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {t('settings.accounts.fullName')} *
                  <input
                    value={form.fullName || ''}
                    onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                    placeholder="e.g. Alex Smith"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Email
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {t('settings.accounts.phone')}
                  <input
                    value={form.phone || ''}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                  />
                </label>
                  </>
                )}
                <label className="text-xs font-semibold text-slate-700">
                  {t('settings.accounts.role')}
                  <select
                    value={form.role || 'user'}
                    onChange={e => setForm(f => ({
                      ...f,
                      role: e.target.value as AdminRole,
                      ...(e.target.value === 'admin' && !f.companyId
                        ? { companyId: companies.some(company => company.id === defaultCompanyId && company.status === 'ACTIVE')
                          ? defaultCompanyId
                          : companies.find(company => company.status === 'ACTIVE')?.id || '' }
                        : {})
                    }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                  >
                    <option value="user">{t('settings.accounts.role.user')}</option>
                    <option value="admin">{t('settings.accounts.role.admin')}</option>
                    <option value="super_admin">{t('settings.accounts.role.superAdmin')}</option>
                  </select>
                </label>
                {form.role === 'admin' && (
                  <label className="text-xs font-semibold text-slate-700">
                    {t('settings.accounts.company')} *
                    <select
                      required
                      value={form.companyId || ''}
                      onChange={e => setForm(f => ({ ...f, companyId: e.target.value }))}
                      className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                    >
                      <option value="">{t('form.selectCompany')}</option>
                      {companies.filter(company => company.status === 'ACTIVE').map(company => (
                        <option key={company.id} value={company.id}>{company.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-xs font-semibold text-slate-700">
                  {t('settings.accounts.status')}
                  <select
                    value={form.status || 'ACTIVE'}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as any }))}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                  >
                    <option value="ACTIVE">{t('settings.accounts.status.active')}</option>
                    <option value="INACTIVE">{t('settings.accounts.status.inactive')}</option>
                  </select>
                </label>
                {!isSsoMode && (
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    {accountModal.editing ? t('settings.accounts.newPassword') : t('settings.accounts.password')}
                    <input
                      type="password"
                      value={(form as any).password || ''}
                      onChange={e => setForm(f => ({ ...f, password: e.target.value } as any))}
                      className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                      placeholder={accountModal.editing ? '••••••••' : t('settings.accounts.passwordPlaceholder')}
                      autoComplete="new-password"
                    />
                  </label>
                )}
              </div>
              <label className="text-xs font-semibold text-slate-700 block">
                {t('settings.accounts.notes')}
                <textarea
                  value={form.notes || ''}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  className="mt-1 w-full p-2 border border-slate-300 rounded-lg text-xs font-normal"
                />
              </label>

              {formError && (
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />{formError}
                </div>
              )}

              <div className="sticky bottom-0 border-t border-slate-100 bg-white pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAccountModal({ open: false, editing: null })}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  {t('settings.cancel')}
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 text-white rounded-lg text-xs font-bold ${isSsoMode ? 'bg-[#F6821F] hover:bg-[#D96812]' : 'bg-blue-600 hover:bg-blue-500'}`}
                >
                  {isSsoMode
                    ? t('settings.accounts.savePermissions')
                    : (accountModal.editing ? t('settings.accounts.update') : t('settings.accounts.create'))}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};