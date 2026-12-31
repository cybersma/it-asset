import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Settings, X } from 'lucide-react';
import { AdminAccount, Company } from '../types';
import { useLanguage } from '../providers/LanguageProvider';

interface AccountSettingsModalProps {
  account: AdminAccount | null;
  companies: Company[];
  onClose: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onSaveCompany: (companyId: string | null) => Promise<void>;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  account,
  companies,
  onClose,
  onChangePassword,
  onSaveCompany
}) => {
  const { t } = useLanguage();
  const [companyId, setCompanyId] = useState(account?.companyId || '');
  const [companySaving, setCompanySaving] = useState(false);
  const [companyMessage, setCompanyMessage] = useState('');
  const [companyError, setCompanyError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const saveCompany = async (event: React.FormEvent) => {
    event.preventDefault();
    setCompanySaving(true);
    setCompanyError('');
    setCompanyMessage('');
    try {
      await onSaveCompany(companyId || null);
      setCompanyMessage(t('account.settings.companySaved'));
    } catch (error) {
      setCompanyError(error instanceof Error ? error.message : t('account.settings.companySaveFailed'));
    } finally {
      setCompanySaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');
    if (!currentPassword || !newPassword) {
      setPasswordError(t('account.settings.passwordRequired'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('account.settings.passwordMismatch'));
      return;
    }
    setPasswordSaving(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage(t('account.settings.passwordChanged'));
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : t('account.settings.passwordChangeFailed'));
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{t('account.settings.title')}</h2>
              <p className="mt-1 text-xs text-slate-500">{account?.fullName || account?.username}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label={t('common.close')} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={saveCompany} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div>
            <h3 className="text-xs font-bold text-slate-800">{t('account.settings.defaultCompany')}</h3>
            <p className="mt-1 text-[11px] text-slate-500">{t('account.settings.defaultCompanyDescription')}</p>
          </div>
          <select
            value={companyId}
            onChange={event => setCompanyId(event.target.value)}
            className="w-full rounded-lg border border-slate-300 p-2 text-xs"
          >
            <option value="">{t('account.settings.useSystemDefault')}</option>
            {companies.filter(company => company.status === 'ACTIVE').map(company => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
          {companyError && <p role="alert" className="flex items-center gap-2 text-xs text-rose-700"><AlertCircle className="h-4 w-4" />{companyError}</p>}
          {companyMessage && <p role="status" className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" />{companyMessage}</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={companySaving} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              {companySaving ? t('settings.saving') : t('account.settings.saveCompany')}
            </button>
          </div>
        </form>

        <form onSubmit={changePassword} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-500" />
            <h3 className="text-xs font-bold text-slate-800">{t('account.settings.changePassword')}</h3>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={event => setCurrentPassword(event.target.value)}
            placeholder={t('account.settings.currentPassword')}
            aria-label={t('account.settings.currentPassword')}
            className="w-full rounded-lg border border-slate-300 p-2 text-xs"
          />
          <input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={event => setNewPassword(event.target.value)}
            placeholder={t('account.settings.newPassword')}
            aria-label={t('account.settings.newPassword')}
            className="w-full rounded-lg border border-slate-300 p-2 text-xs"
          />
          <input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={event => setConfirmPassword(event.target.value)}
            placeholder={t('account.settings.confirmPassword')}
            aria-label={t('account.settings.confirmPassword')}
            className="w-full rounded-lg border border-slate-300 p-2 text-xs"
          />
          {passwordError && <p role="alert" className="flex items-center gap-2 text-xs text-rose-700"><AlertCircle className="h-4 w-4 shrink-0" />{passwordError}</p>}
          {passwordMessage && <p role="status" className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" />{passwordMessage}</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={passwordSaving} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50">
              {passwordSaving ? t('settings.saving') : t('account.settings.changePassword')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
