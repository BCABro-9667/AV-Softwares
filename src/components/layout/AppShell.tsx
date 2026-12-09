import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { OFFICIAL_LOGO_URL } from '../../lib/brand';
import { getPref, setPref } from '../../lib/cache';

export type AppRoute =
  | 'dashboard'
  | 'quotations'
  | 'quotation-new'
  | 'quotation-edit'
  | 'quotation-detail'
  | 'quotation-preview'
  | 'clients'
  | 'client-detail'
  | 'catalogue'
  | 'templates'
  | 'payments'
  | 'settings';

interface AppShellProps {
  activeRoute: AppRoute;
  breadcrumb: string;
  userId: string;
  onNavigate: (path: string) => void;
  onPrefetch?: (path: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: string;
  label: string;
  path: string;
  match: AppRoute[];
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    match: ['dashboard'],
    Icon: Home,
  },
  {
    id: 'quotations',
    label: 'Quotations',
    path: '/quotations',
    match: ['quotations', 'quotation-new', 'quotation-edit', 'quotation-detail', 'quotation-preview'],
    Icon: FileText,
  },
  {
    id: 'clients',
    label: 'Clients',
    path: '/clients',
    match: ['clients', 'client-detail'],
    Icon: Users,
  },
  {
    id: 'catalogue',
    label: 'Catalogue',
    path: '/catalogue',
    match: ['catalogue'],
    Icon: Package,
  },
  {
    id: 'templates',
    label: 'Templates',
    path: '/templates',
    match: ['templates'],
    Icon: FileSpreadsheet,
  },
  {
    id: 'payments',
    label: 'Payments & Expenses',
    path: '/payments',
    match: ['payments'],
    Icon: CreditCard,
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    match: ['settings'],
    Icon: Settings,
  },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeRoute,
  breadcrumb,
  userId,
  onNavigate,
  onPrefetch,
  onLogout,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return (
        getPref('avq_sidebar', '') === '1' ||
        localStorage.getItem('avq_sidebar_collapsed') === '1'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const formattedDate = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(now);
  const formattedTime = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      setPref('avq_sidebar', next ? '1' : '0');
      try {
        localStorage.setItem('avq_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full">
      <div
        className={`py-4 border-b border-[hsl(var(--border))]/70 flex items-center ${
          isCollapsed ? 'px-3 justify-center' : 'px-5 justify-between'
        }`}
      >
        <a
          href="/dashboard"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/dashboard');
            setMobileOpen(false);
          }}
          onMouseEnter={() => onPrefetch?.('/dashboard')}
          title="AV Softwares"
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <span className="w-9 h-9 rounded-xl bg-white border border-[hsl(var(--border))]/70 p-1 flex items-center justify-center shrink-0">
            <img
              src={OFFICIAL_LOGO_URL}
              alt="AV Softwares logo"
              className="w-full h-full object-contain"
            />
          </span>
          {!isCollapsed && (
            <span className="text-sm font-bold tracking-tight text-[hsl(var(--foreground))]">
              AV Softwares
            </span>
          )}
        </a>
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const isActive = item.match.includes(activeRoute);
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.path);
                setMobileOpen(false);
              }}
              onMouseEnter={() => onPrefetch?.(item.path)}
              onFocus={() => onPrefetch?.(item.path)}
              aria-label={item.label}
              title={isCollapsed ? item.label : undefined}
              className={`w-full flex items-center ${
                isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
              } py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap text-left ${
                isActive
                  ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--surface))]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[hsl(var(--border))]/70 space-y-2">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`hidden lg:flex w-full items-center ${
            isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
          } py-2 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--surface))] rounded-xl transition-colors`}
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span>Collapse sidebar</span>
            </>
          )}
        </button>

        <div
          className={`flex items-center ${
            isCollapsed ? 'justify-center' : 'justify-between gap-2 px-2'
          } py-1`}
        >
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[hsl(var(--foreground))] truncate">
                Avdhesh Kumar
              </p>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))] truncate">{userId}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 text-[hsl(var(--muted-foreground))] hover:text-red-600 rounded-xl hover:bg-[hsl(var(--surface))] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
      {/* Desktop Collapsible Flat Sidebar */}
      <aside
        className={`hidden lg:block no-print ${
          collapsed ? 'w-[72px]' : 'w-[244px]'
        } shrink-0 border-r border-[hsl(var(--border))]/70 bg-[hsl(var(--background))] sticky top-0 h-screen transition-[width] duration-200 ease-out`}
      >
        {renderNavContent(collapsed)}
      </aside>

      {/* Mobile Flat Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-[hsl(var(--background))] border-r border-[hsl(var(--border))] h-full z-10">
            {renderNavContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-[hsl(var(--border))]/70 bg-[hsl(var(--background))] flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="hidden sm:inline text-xs font-medium text-[hsl(var(--muted-foreground))] truncate">
              {breadcrumb}
            </span>
          </div>

          <div
            data-testid="topbar-greeting"
            className="ml-auto flex items-center gap-2.5 min-w-0 shrink-0"
          >
            <span className="text-sm font-semibold text-[hsl(var(--accent-green))] truncate">
              Hi Avdhesh, {greeting}
            </span>
            <span className="hidden md:inline text-[hsl(var(--muted-foreground))]">·</span>
            <span className="hidden sm:inline text-xs font-mono-num text-[hsl(var(--muted-foreground))] whitespace-nowrap">
              {formattedDate} · {formattedTime}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 print:p-0 max-w-[1360px] print:max-w-none w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
