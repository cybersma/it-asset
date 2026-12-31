import React, { useState } from 'react';
import { KeyRound, Save } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';
import { ThemeSwitcher } from './ThemeSwitcher';

interface FirstPasswordChangeViewProps {
  onChangePassword: (newPassword: string) => Promise<void>;
}

export const FirstPasswordChangeView: React.FC<FirstPasswordChangeViewProps> = ({ onChangePassword }) => {
  const { t } = useLanguage();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError(t('auth.password.minLength'));
      return;
    }
    if (password !== confirmation) {
      setError(t('auth.password.mismatch'));
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onChangePassword(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.password.changeFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-[#F8FAFD] via-white to-[#FFF7EF] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher />
      </div>
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white dark:bg-[#1E293B] rounded-2xl shadow-xl shadow-slate-200/70 dark:shadow-slate-950/50 border border-slate-200/90 dark:border-slate-700/70 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF0E2] text-[#B85B00] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#202124]">{t('auth.password.requiredTitle')}</h1>
            <p className="text-xs text-slate-500">{t('auth.password.requiredDescription')}</p>
          </div>
        </div>
        <input
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          aria-label={t('auth.password.new')}
          placeholder={t('auth.password.newPlaceholder')}
          autoFocus
          className="w-full px-3 py-2.5 text-sm bg-[#F8FAFD] border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/30 focus:border-[#F6821F]"
        />
        <input
          type="password"
          value={confirmation}
          onChange={event => setConfirmation(event.target.value)}
          aria-label={t('auth.password.confirm')}
          placeholder={t('auth.password.confirmPlaceholder')}
          className="w-full px-3 py-2.5 text-sm bg-[#F8FAFD] border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/30 focus:border-[#F6821F]"
        />
        {error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 bg-[#F6821F] hover:bg-[#D96812] disabled:opacity-50 text-white rounded-lg text-sm font-bold shadow-sm shadow-orange-500/20 flex items-center justify-center gap-2 transition"
        >
          <Save className="w-4 h-4" /> {saving ? t('auth.password.saving') : t('auth.password.save')}
        </button>
      </form>
    </div>
  );
};
