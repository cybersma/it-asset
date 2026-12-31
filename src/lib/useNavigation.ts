import { useCallback, useEffect, useState } from 'react';
import { ActiveTab } from '../components/Sidebar';
import { AdminRole } from '../types';
import { hasPermission } from './permissions';

const tabPaths: Record<ActiveTab, string> = {
  dashboard: '/',
  tickets: '/tickets',
  laptops: '/laptops',
  pcs: '/pcs',
  monitors: '/monitors',
  'desk-phones': '/desk-phones',
  'seat-map': '/seat-map',
  users: '/users',
  mailing: '/mailing',
  network: '/network',
  licenses: '/licenses',
  vendors: '/vendors',
  credentials: '/credentials',
  archive: '/archive',
  mcp_api: '/ai',
  settings: '/settings'
};

const pathTabs = Object.fromEntries(
  Object.entries(tabPaths).map(([tab, route]) => [route, tab])
) as Record<string, ActiveTab>;

const detailTabs = ['laptops', 'pcs', 'monitors', 'desk-phones', 'users', 'network', 'licenses', 'vendors', 'credentials'] as const;

function readRoute() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const ticketMatch = path.match(/^\/tickets\/([^/]+)$/);
  if (ticketMatch) {
    try {
      return { tab: 'tickets' as ActiveTab, ticketId: decodeURIComponent(ticketMatch[1]), aiSessionId: null, detailId: null };
    } catch {
      return { tab: 'tickets' as ActiveTab, ticketId: null, aiSessionId: null, detailId: null };
    }
  }
  const aiSessionMatch = path.match(/^\/ai\/chat\/([^/]+)$/);
  if (aiSessionMatch) {
    try {
      return { tab: 'mcp_api' as ActiveTab, ticketId: null, aiSessionId: decodeURIComponent(aiSessionMatch[1]), detailId: null };
    } catch {
      return { tab: 'mcp_api' as ActiveTab, ticketId: null, aiSessionId: null, detailId: null };
    }
  }
  const detailMatch = path.match(/^\/(laptops|pcs|monitors|desk-phones|users|network|licenses|vendors|credentials)\/([^/]+)$/);
  if (detailMatch) {
    try {
      return {
        tab: detailMatch[1] as ActiveTab,
        ticketId: null,
        aiSessionId: null,
        detailId: decodeURIComponent(detailMatch[2])
      };
    } catch {
      return { tab: detailMatch[1] as ActiveTab, ticketId: null, aiSessionId: null, detailId: null };
    }
  }
  return {
    tab: path === '/rental-contracts' ? 'laptops' : path === '/demo' ? 'dashboard' : pathTabs[path] || 'dashboard',
    ticketId: null,
    aiSessionId: null,
    detailId: null
  };
}

function isKnownPath() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path in pathTabs || path === '/rental-contracts' || path === '/demo') return true;
  const ticketMatch = path.match(/^\/tickets\/([^/]+)$/);
  const aiSessionMatch = path.match(/^\/ai\/chat\/([^/]+)$/);
  const detailMatch = path.match(/^\/(laptops|pcs|monitors|desk-phones|users|network|licenses|vendors|credentials)\/([^/]+)$/);
  if (detailMatch) {
    try {
      return Boolean(decodeURIComponent(detailMatch[2]));
    } catch {
      return false;
    }
  }
  const routeMatch = ticketMatch || aiSessionMatch;
  if (!routeMatch) return false;
  try {
    return Boolean(decodeURIComponent(routeMatch[1]));
  } catch {
    return false;
  }
}

export function useNavigation(role: AdminRole) {
  const [route, setRoute] = useState(readRoute);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const canOpenTab = (tab: ActiveTab) => {
    if (tab === 'dashboard' || ['laptops', 'pcs', 'monitors', 'desk-phones', 'seat-map'].includes(tab)) return true;
    if (tab === 'network') return hasPermission(role, 'view_network');
    if (tab === 'tickets') return hasPermission(role, 'manage_tickets');
    if (tab === 'users') return hasPermission(role, 'view_users');
    if (tab === 'mailing') return hasPermission(role, 'view_mailing');
    if (tab === 'vendors') return hasPermission(role, 'view_vendors');
    if (['licenses', 'credentials'].includes(tab)) return hasPermission(role, 'view_services');
    if (tab === 'settings') return hasPermission(role, 'manage_settings');
    return role !== 'user';
  };

  useEffect(() => {
    const syncRoute = () => {
      if (!isKnownPath()) {
        window.history.replaceState({}, '', tabPaths.dashboard);
      } else if (window.location.pathname === '/rental-contracts') {
        window.history.replaceState({}, '', tabPaths.laptops);
      }
      setRoute(readRoute());
      setIsMobileMenuOpen(false);
    };
    window.addEventListener('popstate', syncRoute);
    syncRoute();
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const navigateToTab = useCallback((tab: ActiveTab) => {
    if (!canOpenTab(tab)) return;
    const path = tabPaths[tab];
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute({ tab, ticketId: null, aiSessionId: null, detailId: null });
    setIsMobileMenuOpen(false);
  }, [role]);

  const replaceToTab = useCallback((tab: ActiveTab) => {
    if (!canOpenTab(tab)) return;
    window.history.replaceState({}, '', tabPaths[tab]);
    setRoute({ tab, ticketId: null, aiSessionId: null, detailId: null });
    setIsMobileMenuOpen(false);
  }, [role]);

  const navigateToTicket = useCallback((ticketId: string) => {
    if (!canOpenTab('tickets')) return;
    const path = `/tickets/${encodeURIComponent(ticketId)}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute({ tab: 'tickets', ticketId, aiSessionId: null, detailId: null });
    setIsMobileMenuOpen(false);
  }, [role]);

  const navigateToChatSession = useCallback((sessionId: string | null) => {
    if (!canOpenTab('mcp_api')) return;
    const path = sessionId ? `/ai/chat/${encodeURIComponent(sessionId)}` : tabPaths.mcp_api;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute({ tab: 'mcp_api', ticketId: null, aiSessionId: sessionId, detailId: null });
    setIsMobileMenuOpen(false);
  }, [role]);

  const navigateToDetail = useCallback((tab: typeof detailTabs[number], id: string) => {
    if (!canOpenTab(tab)) return;
    const path = `/${tab}/${encodeURIComponent(id)}`;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute({ tab, ticketId: null, aiSessionId: null, detailId: id });
  }, [role]);

  useEffect(() => {
    if (canOpenTab(route.tab)) return;
    window.history.replaceState({}, '', tabPaths.dashboard);
    setRoute({ tab: 'dashboard', ticketId: null, aiSessionId: null, detailId: null });
  }, [role, route.tab]);

  return {
    activeTab: route.tab,
    ticketId: route.ticketId,
    aiSessionId: route.aiSessionId,
    detailId: route.detailId,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    canOpenTab,
    navigateToTab,
    replaceToTab,
    navigateToTicket,
    navigateToChatSession,
    navigateToDetail
  };
}
