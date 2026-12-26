import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  GitBranch,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getInitials } from '@/utils/format';
import { cn } from '@/utils/cn';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'OVERVIEW',
    items: [{ label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'MANAGEMENT',
    items: [
      { label: 'Employees', to: '/employees', icon: Users },
      { label: 'Brands', to: '/brands', icon: Building2 },
      { label: 'Pods', to: '/pods', icon: Layers },
      { label: 'Processes', to: '/processes', icon: GitBranch },
      { label: 'Resource Assignments', to: '/assignments', icon: Briefcase },
      { label: 'Working Rules', to: '/working-rules', icon: SlidersHorizontal },
      { label: 'Leaves & Holidays', to: '/leaves-holidays', icon: CalendarDays },
    ],
  },
  {
    label: 'SCHEDULING',
    items: [
      { label: 'Monthly Roster', to: '/roster', icon: CalendarClock },
      { label: 'Conflicts', to: '/conflicts', icon: AlertTriangle },
      { label: 'Reports', to: '/reports', icon: BarChart3 },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/employees': 'Employees',
  '/brands': 'Brands',
  '/pods': 'Pods',
  '/processes': 'Processes',
  '/assignments': 'Resource Assignments',
  '/working-rules': 'Working Rules',
  '/leaves-holidays': 'Leaves & Holidays',
  '/roster': 'Monthly Roster',
  '/conflicts': 'Conflicts',
  '/reports': 'Reports',
};

export function AppLayout() {
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const displayName =
    profile?.full_name || user?.email?.split('@')[0] || 'Operations Manager';

  const segments = location.pathname.split('/').filter(Boolean);
  const baseRoute = `/${segments[0] || 'dashboard'}`;
  const pageTitle = ROUTE_TITLES[baseRoute] || 'Smart Roster';
  const isDetail = segments.length > 1;

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-border px-4">
        <Link
          to="/dashboard"
          className="flex items-center gap-2.5"
          onClick={() => setMobileOpen(false)}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-white">
            SR
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-foreground">Smart Roster</div>
            <div className="text-[11px] text-muted-foreground">
              Workforce &amp; Operations
            </div>
          </div>
        </Link>
        <button
          type="button"
          className="rounded-md p-1 text-muted-foreground hover:bg-slate-100 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav links grouped by section */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary-light text-primary'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-foreground'
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom profile + logout */}
      <div className="border-t border-border p-3">
        <div className="mb-2 flex items-center gap-2.5 rounded-md px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-foreground">
            {getInitials(displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-foreground">
              {displayName}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              Operations Manager
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-destructive"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-white lg:fixed lg:inset-y-0 lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[85vw] flex-col bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-1.5 text-sm">
              <Link
                to={baseRoute}
                className={cn(
                  'font-semibold',
                  isDetail ? 'text-muted-foreground hover:text-foreground' : 'text-foreground'
                )}
              >
                {pageTitle}
              </Link>
              {isDetail && (
                <>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  <span className="font-semibold text-foreground">Details</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              {displayName}
            </span>
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-light text-xs font-semibold text-primary"
              title={user?.email || displayName}
            >
              {getInitials(displayName)}
            </div>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
