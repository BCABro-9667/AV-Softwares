import { useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { AppShell, type AppRoute } from './components/layout/AppShell';
import {
  apiRequest,
  prefetchRouteData,
  setMemoryToken,
  setUnauthorizedHandler,
  triggerBackgroundSync,
} from './lib/api';
import {
  clearClientCache,
  getPref,
  removePref,
  setCacheNamespace,
  setPref,
} from './lib/cache';
import { CataloguePage } from './pages/CataloguePage';
import { ClientDetailPage } from './pages/ClientDetailPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { PaymentsExpensesPage } from './pages/PaymentsExpensesPage';
import { PublicQuotationPage } from './pages/PublicQuotationPage';
import { QuotationBuilderPage } from './pages/QuotationBuilderPage';
import { QuotationDetailPage } from './pages/QuotationDetailPage';
import { QuotationPreviewPage } from './pages/QuotationPreviewPage';
import { QuotationsListPage } from './pages/QuotationsListPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplatesPage } from './pages/TemplatesPage';

interface ParsedRoute {
  route: AppRoute | 'public' | 'login';
  id?: string;
  token?: string;
  query: URLSearchParams;
  breadcrumb: string;
}

function parseLocation(loc: { pathname: string; search: string }): ParsedRoute {
  const path = loc.pathname.replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(loc.search);

  if (path.startsWith('/q/')) {
    const token = decodeURIComponent(path.slice(3));
    return { route: 'public', token, query, breadcrumb: 'Public Quotation' };
  }
  if (path === '/login') {
    return { route: 'login', query, breadcrumb: 'Sign In' };
  }
  if (path === '/' || path === '/dashboard') {
    return { route: 'dashboard', query, breadcrumb: 'AV Softwares / Dashboard' };
  }
  if (path === '/clients') {
    return { route: 'clients', query, breadcrumb: 'AV Softwares / Clients' };
  }
  if (path.startsWith('/clients/')) {
    const id = path.slice('/clients/'.length);
    return { route: 'client-detail', id, query, breadcrumb: 'AV Softwares / Clients / Profile' };
  }
  if (path === '/quotations') {
    return { route: 'quotations', query, breadcrumb: 'AV Softwares / Quotations' };
  }
  if (path === '/quotations/new') {
    return {
      route: 'quotation-new',
      query,
      breadcrumb: 'AV Softwares / Quotations / New',
    };
  }
  if (path.startsWith('/quotations/')) {
    const rest = path.slice('/quotations/'.length).split('/');
    const id = rest[0];
    if (rest[1] === 'edit') {
      return {
        route: 'quotation-edit',
        id,
        query,
        breadcrumb: 'AV Softwares / Quotations / Edit',
      };
    }
    if (rest[1] === 'preview') {
      return {
        route: 'quotation-preview',
        id,
        query,
        breadcrumb: 'AV Softwares / Quotations / Preview',
      };
    }
    return {
      route: 'quotation-detail',
      id,
      query,
      breadcrumb: 'AV Softwares / Quotations / Detail',
    };
  }
  if (path === '/catalogue') {
    return { route: 'catalogue', query, breadcrumb: 'AV Softwares / Catalogue' };
  }
  if (path === '/templates') {
    return { route: 'templates', query, breadcrumb: 'AV Softwares / Templates' };
  }
  if (path === '/payments') {
    return { route: 'payments', query, breadcrumb: 'AV Softwares / Payments & Expenses' };
  }
  if (path === '/settings') {
    return { route: 'settings', query, breadcrumb: 'AV Softwares / Settings' };
  }
  return { route: 'dashboard', query, breadcrumb: 'AV Softwares / Dashboard' };
}

export default function App() {
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));
  const initialUserHint = getPref('avq_user_hint', '');
  if (initialUserHint) {
    setCacheNamespace(initialUserHint);
  }

  const [authChecked, setAuthChecked] = useState(() => Boolean(initialUserHint));
  const [setupRequired, setSetupRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(() => Boolean(initialUserHint));
  const [userId, setUserId] = useState(() => initialUserHint);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );

  const navigate = (to: string) => {
    const url = new URL(to, window.location.origin);
    if (url.pathname === loc.pathname && url.search === loc.search) return;
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setLoc({ pathname: url.pathname, search: url.search });
    if (
      url.pathname !== '/login' &&
      !url.pathname.startsWith('/q/') &&
      !url.pathname.includes('/new') &&
      !url.pathname.includes('/edit')
    ) {
      setPref('avq_last_route', `${url.pathname}${url.search}`);
    }
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const onPop = () => {
      setLoc({ pathname: window.location.pathname, search: window.location.search });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthenticated(false);
      setUserId('');
      setMemoryToken(null);
      removePref('avq_user_hint');
      clearClientCache();
    });

    apiRequest<{ setupRequired: boolean; authenticated: boolean; userId: string | null }>(
      '/api/auth/status',
    )
      .then((res) => {
        setSetupRequired(res.setupRequired);
        setAuthenticated(res.authenticated);
        const uid = res.userId || '';
        setUserId(uid);
        if (res.authenticated && uid) {
          setPref('avq_user_hint', uid);
          setCacheNamespace(uid);
        } else {
          removePref('avq_user_hint');
          clearClientCache();
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  // Background syncing when authenticated (on mount, focus, online, and every 60s when visible)
  useEffect(() => {
    if (!authenticated || !userId) return;
    setCacheNamespace(userId);

    // Restore last route on initial entry to '/' if saved in cookies/localStorage
    if (window.location.pathname === '/' && !window.location.search) {
      const savedRoute = getPref('avq_last_route', '');
      if (savedRoute && savedRoute.startsWith('/') && savedRoute !== '/' && savedRoute !== '/login') {
        window.history.replaceState({}, '', savedRoute);
        const restored = new URL(savedRoute, window.location.origin);
        setLoc({ pathname: restored.pathname, search: restored.search });
      }
    }

    const runSync = () => {
      if (document.visibilityState === 'hidden') return;
      void triggerBackgroundSync();
    };

    const initialTimer = window.setTimeout(runSync, 200);
    const interval = window.setInterval(runSync, 60_000);
    const onFocus = () => runSync();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runSync();
    };
    const onOnline = () => runSync();

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [authenticated, userId]);

  const applyTheme = (next: 'light' | 'dark') => {
    setTheme(next);
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    setPref('avq_theme', next);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {}
    setMemoryToken(null);
    clearClientCache();
    setAuthenticated(false);
    setUserId('');
    navigate('/login');
    toast.success('Signed out');
  };

  const parsed = parseLocation(loc);

  // Public shared quotation route bypasses admin authentication completely
  if (parsed.route === 'public' && parsed.token) {
    return (
      <>
        <Toaster position="bottom-right" richColors />
        <PublicQuotationPage token={parsed.token} />
      </>
    );
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[hsl(var(--background))] text-xs text-[hsl(var(--muted-foreground))]">
        Loading AV Softwares...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <>
        <Toaster position="bottom-right" richColors />
        <LoginPage
          setupRequired={setupRequired}
          onAuthenticated={(uid) => {
            setPref('avq_user_hint', uid);
            setCacheNamespace(uid);
            setSetupRequired(false);
            setAuthenticated(true);
            setUserId(uid);
            void triggerBackgroundSync();
            if (loc.pathname === '/login' || loc.pathname === '/') {
              navigate('/dashboard');
            }
          }}
        />
      </>
    );
  }

  const activeRoute: AppRoute =
    parsed.route === 'login' ? 'dashboard' : (parsed.route as AppRoute);

  return (
    <>
      <Toaster position="bottom-right" richColors />
      <AppShell
        activeRoute={activeRoute}
        breadcrumb={parsed.breadcrumb}
        userId={userId || 'owner'}
        onNavigate={navigate}
        onPrefetch={prefetchRouteData}
        onLogout={handleLogout}
      >
        {activeRoute === 'dashboard' && <DashboardPage onNavigate={navigate} theme={theme} />}
        {activeRoute === 'clients' && <ClientsPage onNavigate={navigate} />}
        {activeRoute === 'client-detail' && parsed.id && (
          <ClientDetailPage clientId={parsed.id} onNavigate={navigate} />
        )}
        {activeRoute === 'quotations' && <QuotationsListPage onNavigate={navigate} />}
        {activeRoute === 'quotation-new' && (
          <QuotationBuilderPage
            initialClientId={parsed.query.get('clientId') || undefined}
            initialTemplateId={parsed.query.get('templateId') || undefined}
            onNavigate={navigate}
          />
        )}
        {activeRoute === 'quotation-edit' && parsed.id && (
          <QuotationBuilderPage quotationId={parsed.id} onNavigate={navigate} />
        )}
        {activeRoute === 'quotation-detail' && parsed.id && (
          <QuotationDetailPage quotationId={parsed.id} onNavigate={navigate} />
        )}
        {activeRoute === 'quotation-preview' && parsed.id && (
          <QuotationPreviewPage quotationId={parsed.id} onNavigate={navigate} />
        )}
        {activeRoute === 'catalogue' && <CataloguePage />}
        {activeRoute === 'templates' && <TemplatesPage onNavigate={navigate} />}
        {activeRoute === 'payments' && <PaymentsExpensesPage onNavigate={navigate} />}
        {activeRoute === 'settings' && <SettingsPage onThemeChange={applyTheme} />}
      </AppShell>
    </>
  );
}
