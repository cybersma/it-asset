import React from 'react';
import { LogIn, Server } from 'lucide-react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import { useLanguage } from '../providers/LanguageProvider';

interface LoginViewProps {
  onSsoLogin: () => void;
  authMode: 'sso' | 'local';
  onLocalLogin: (username: string, password: string) => Promise<void>;
}

export const LoginView: React.FC<LoginViewProps> = ({ onSsoLogin, authMode, onLocalLogin }) => {
  const { t } = useLanguage();
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const submitLocalLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await onLocalLogin(username, password);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Đăng nhập thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-[#F8FAFD] via-white to-[#FFF7EF] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4">
      <div className="absolute right-4 top-4 flex items-center gap-2">
        <ThemeSwitcher />
        <LanguageSwitcher variant="light" />
      </div>
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-6">
          <div className="w-14 h-14 bg-[#F6821F] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-orange-500/25 mb-3">
            <Server className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-[#202124] dark:text-white tracking-tight">IT SysAdmin</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('login.brandSubtitle')}</p>
        </div>

        <div className="bg-white dark:bg-[#1E293B] rounded-2xl shadow-xl shadow-slate-200/70 dark:shadow-slate-950/50 border border-slate-200/90 dark:border-slate-700/70 p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#202124] dark:text-white">Đăng nhập</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {authMode === 'sso' ? 'Sử dụng tài khoản CyberSMA trong workspace của bạn.' : 'Sử dụng tài khoản quản trị của máy chủ này.'}
            </p>
          </div>
          {authMode === 'sso' ? (
            <button type="button" onClick={onSsoLogin} className="w-full py-2.5 bg-[#F6821F] hover:bg-[#D96812] text-white rounded-lg text-sm font-bold transition shadow-sm shadow-orange-500/20 flex items-center justify-center gap-2">
              <LogIn className="w-4 h-4" />
              Đăng nhập bằng CyberSMA
            </button>
          ) : (
            <form onSubmit={submitLocalLogin} className="space-y-3">
              <input value={username} onChange={event => setUsername(event.target.value)} placeholder="Tên đăng nhập" autoComplete="username" className="w-full rounded-lg border border-slate-300 bg-[#F8FAFD] px-3 py-2 text-sm text-[#202124] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/30 focus:border-[#F6821F]" />
              <input value={password} onChange={event => setPassword(event.target.value)} placeholder="Mật khẩu" type="password" autoComplete="current-password" className="w-full rounded-lg border border-slate-300 bg-[#F8FAFD] px-3 py-2 text-sm text-[#202124] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F6821F]/30 focus:border-[#F6821F]" />
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button type="submit" disabled={submitting} className="w-full py-2.5 bg-[#F6821F] hover:bg-[#D96812] disabled:opacity-60 text-white rounded-lg text-sm font-bold transition shadow-sm shadow-orange-500/20 flex items-center justify-center gap-2">
                <LogIn className="w-4 h-4" />
                {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500 mt-4">
          © 2026 CYBERSMA · IT Asset Management
        </p>
      </div>
    </div>
  );
};
