import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AdminAccount, AdminRole } from '../types';
import { api, AUTH_EXPIRED_EVENT, getAuthToken, setAuthToken } from '../lib/api';
import { DEMO_ACCOUNT, exitDemoMode, isDemoMode } from '../lib/demo-store';

type AuthContextValue = {
  account: AdminAccount | null;
  role: AdminRole;
  authMode: 'sso' | 'local';
  checking: boolean;
  login: (username: string, password: string) => Promise<AdminAccount>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateDefaultCompany: (companyId: string | null) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [account, setAccount] = useState<AdminAccount | null>(null);
  const [role, setRole] = useState<AdminRole>('admin');
  const [checking, setChecking] = useState(true);
  const [authMode, setAuthMode] = useState<'sso' | 'local'>('sso');

  useEffect(() => {
    const restoreSession = async () => {
      if (isDemoMode()) {
        setAuthMode('local');
        setAccount(DEMO_ACCOUNT);
        setRole(DEMO_ACCOUNT.role);
        setChecking(false);
        return;
      }
      try {
        const modeResponse = await fetch('/api/auth/mode');
        if (modeResponse.ok) {
          const mode = (await modeResponse.json() as { mode?: string }).mode;
          if (mode === 'local' || mode === 'sso') setAuthMode(mode);
        }
      } catch {
        // Keep the safe SSO default when the mode endpoint is unavailable.
      }
      const hash = window.location.hash;
      const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
      const ssoToken = params.get('sso_token');
      if (ssoToken) {
        setAuthToken(ssoToken);
        localStorage.removeItem('it_asset_sso_logged_out');
        window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
      }
      const token = getAuthToken();
      if (!token) {
        setChecking(false);
        return;
      }
      try {
        const currentAccount = await api.getMe();
        setAccount(currentAccount);
        setRole(currentAccount.role);
      } catch {
        setAuthToken(null);
      } finally {
        setChecking(false);
      }
    };
    restoreSession();
  }, []);

  useEffect(() => {
    const handleAuthExpired = () => {
      setAuthToken(null);
      setAccount(null);
      setRole('admin');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    account,
    role,
    authMode,
    checking,
    async login(username, password) {
      const session = await api.login(username, password);
      setAuthToken(session.token);
      setAccount(session.account);
      setRole(session.account.role);
      return session.account;
    },
    async changePassword(currentPassword, newPassword) {
      await api.changePassword(currentPassword, newPassword);
      if (account) setAccount({ ...account, mustChangePassword: false });
    },
    async updateDefaultCompany(companyId) {
      const savedCompanyId = await api.updateAccountCompany(companyId);
      setAccount(currentAccount => currentAccount ? { ...currentAccount, companyId: savedCompanyId || undefined } : currentAccount);
    },
    async logout() {
      if (isDemoMode()) {
        exitDemoMode();
        window.location.href = 'https://cybersma.org/';
        return;
      }
      await api.logout();
      setAuthToken(null);
      localStorage.setItem('it_asset_sso_logged_out', '1');
      setAccount(null);
    }
  }), [account, role, authMode, checking]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phải được dùng bên trong AuthProvider');
  return context;
}
