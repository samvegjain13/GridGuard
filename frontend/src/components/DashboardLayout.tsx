import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Home,
  Clock,
  Receipt,
  Bell,
  Sparkles,
  ShieldCheck,
  History,
  LayoutDashboard,
  Cpu,
  Flame,
  SearchAlert,
  Sliders,
  Building2,
  Layers,
  TrendingUp,
  Award,
  AlertTriangle,
  FileText,
  Users,
  CreditCard,
  Gauge,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Menu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';
import SimulatedBadge from './SimulatedBadge';
import ConnectionStatus from './ConnectionStatus';
import ThemeToggle from './ThemeToggle';
import PageTransition from './ui/PageTransition';

export interface NavItem {
  label: string;
  path: string;
  icon: ReactNode;
  badge?: string;
}

const TIER_LABEL: Record<string, string> = {
  BASIC: 'MY HOME',
  PRO: 'MY APPLIANCES',
  ENTERPRISE: 'MY ORGANIZATION',
};

export default function DashboardLayout({ children, connState }: { children: ReactNode; connState: string }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const tier = user?.effective_tier || 'BASIC';

  // Close the mobile drawer on navigation
  useEffect(() => setMobileOpen(false), [location.pathname]);

  const tierNav: Record<string, { suiteTitle: string; links: NavItem[]; toolTitle?: string; tools?: NavItem[] }> = {
    BASIC: {
      suiteTitle: 'My Home',
      links: [
        { label: 'Household Overview', path: '/dashboard', icon: <Home size={15} /> },
        { label: 'Usage History', path: '/dashboard/history', icon: <Clock size={15} /> },
        { label: 'Daily Bill Analysis', path: '/dashboard/bill', icon: <Receipt size={15} /> },
        { label: 'Budget Guardian', path: '/dashboard/budget', icon: <ShieldCheck size={15} /> },
        { label: 'Alerts', path: '/dashboard/alerts', icon: <Bell size={15} /> },
        { label: 'Energy Recommendations', path: '/dashboard/recommendations', icon: <Sparkles size={15} /> },
      ],
      toolTitle: 'Account',
      tools: [
        { label: 'Plans & Subscription', path: '/dashboard/subscription', icon: <CreditCard size={15} /> },
      ],
    },
    PRO: {
      suiteTitle: 'My Appliances',
      links: [
        { label: 'Appliance Overview', path: '/dashboard', icon: <LayoutDashboard size={15} /> },
        { label: 'Appliance Meters', path: '/dashboard/appliances', icon: <Cpu size={15} /> },
        { label: 'Appliance History', path: '/dashboard/appliance-history', icon: <History size={15} /> },
        { label: 'Hourly Usage', path: '/dashboard/hourly', icon: <Clock size={15} /> },
        { label: 'Occupancy Intelligence', path: '/dashboard/occupancy-flow', icon: <Flame size={15} />, badge: 'Sensor' },
      ],
      toolTitle: 'Smart Tools',
      tools: [
        { label: 'Energy Leak Detective', path: '/dashboard/leaks', icon: <SearchAlert size={15} />, badge: 'AI' },
        { label: 'Savings Simulator', path: '/dashboard/simulator-calc', icon: <Sliders size={15} /> },
        { label: 'Appliance Optimization', path: '/dashboard/optimize', icon: <Sparkles size={15} /> },
        { label: 'Hourly Alerts', path: '/dashboard/alerts', icon: <Bell size={15} /> },
        { label: 'Plans & Subscription', path: '/dashboard/subscription', icon: <CreditCard size={15} /> },
      ],
    },
    ENTERPRISE: {
      suiteTitle: 'My Organization',
      links: [
        { label: 'Command Center', path: '/dashboard', icon: <Building2 size={15} /> },
        { label: 'Building Portfolio', path: '/dashboard/buildings', icon: <Building2 size={15} /> },
        { label: 'Floors & Zones', path: '/dashboard/floormap', icon: <Layers size={15} /> },
        { label: 'Equipment Load', path: '/dashboard/equipment', icon: <Cpu size={15} /> },
      ],
      toolTitle: 'Insights',
      tools: [
        { label: 'Energy Score', path: '/dashboard/energy-score', icon: <Gauge size={15} /> },
        { label: 'Demand Forecasting', path: '/dashboard/forecast', icon: <TrendingUp size={15} />, badge: 'ML' },
        { label: 'Energy Benchmarking', path: '/dashboard/benchmarks', icon: <Award size={15} /> },
        { label: 'Facility Anomalies', path: '/dashboard/anomalies', icon: <AlertTriangle size={15} /> },
        { label: 'Reports', path: '/dashboard/reports', icon: <FileText size={15} /> },
        { label: 'Team & Access', path: '/dashboard/team', icon: <Users size={15} /> },
        { label: 'Plans & Subscription', path: '/dashboard/subscription', icon: <CreditCard size={15} /> },
      ],
    },
  };

  const currentConfig = tierNav[tier] || tierNav.BASIC;

  const renderNav = (items: NavItem[], kind: 'primary' | 'tool') =>
    items.map((item) => {
      const active = location.pathname === item.path;
      const accent = kind === 'primary' ? 'var(--brand-primary)' : 'var(--signal)';
      return (
        <Link
          key={item.path}
          to={item.path}
          title={collapsed ? item.label : undefined}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: collapsed ? '0.62rem 0' : '0.5rem 0.7rem',
            justifyContent: collapsed ? 'center' : 'flex-start',
            borderRadius: 'var(--radius-sm)',
            textDecoration: 'none',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            fontWeight: active ? 600 : 500,
            letterSpacing: '0.02em',
            color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
            background: active ? 'var(--bg-surface-hover)' : 'transparent',
            transition: 'background 0.15s ease, color 0.15s ease',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          {active && (
            <motion.span
              layoutId={`nav-notch-${kind}`}
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
              style={{
                position: 'absolute',
                left: 0,
                top: 6,
                bottom: 6,
                width: 3,
                borderRadius: 2,
                background: accent,
              }}
            />
          )}
          <span style={{ color: active ? accent : 'var(--text-tertiary)', flexShrink: 0, display: 'flex' }}>
            {item.icon}
          </span>
          {!collapsed && (
            <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
              {item.badge && (
                <span
                  className="tag"
                  style={{
                    color: accent,
                    background: kind === 'primary' ? 'var(--brand-primary-subtle)' : 'var(--signal-subtle)',
                    fontSize: '0.5625rem',
                  }}
                >
                  {item.badge}
                </span>
              )}
            </span>
          )}
        </Link>
      );
    });

  const sidebarNode = (
    <aside
      style={{
        width: collapsed ? 64 : 252,
        background: 'var(--bg-surface)',
        borderRight: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        transition: 'width 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        flexShrink: 0,
        zIndex: 60,
        height: '100vh',
        position: 'sticky',
        top: 0,
      }}
    >
      {/* Brand */}
      <div
        style={{
          height: 56,
          padding: collapsed ? '0 0.6rem' : '0 1rem',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          overflow: 'hidden',
        }}
      >
        {!collapsed ? <Logo size="md" /> : (
          <svg width={24} height={24} viewBox="0 0 32 32" fill="none">
            <path d="M16 2L28 7v9c0 7.2-5 12.4-12 14C9 28.4 4 23.2 4 16V7l12-5z" fill="var(--brand-primary)" fillOpacity={0.14} stroke="var(--brand-primary)" strokeWidth={1.6} />
            <path d="M17.6 8.5L11 17h4.4l-1 6.5L21 15h-4.4l1-6.5z" fill="var(--brand-primary)" />
          </svg>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="btn-ghost"
          style={{ padding: '0.35rem', borderRadius: 'var(--radius-sm)', display: collapsed ? 'none' : 'inline-flex' }}
          title="Collapse sidebar"
        >
          <PanelLeftClose size={15} />
        </button>
      </div>
      {collapsed && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '0.5rem 0' }}>
          <button onClick={() => setCollapsed(false)} className="btn-ghost" style={{ padding: '0.35rem' }} title="Expand sidebar">
            <PanelLeftOpen size={15} />
          </button>
        </div>
      )}

      {/* Nav */}
      <div style={{ flex: 1, padding: '0.9rem 0.6rem', overflowY: 'auto' }}>
        {!collapsed && (
          <div className="micro-label" style={{ padding: '0 0.55rem 0.55rem' }}>
            {currentConfig.suiteTitle}
          </div>
        )}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
          {renderNav(currentConfig.links, 'primary')}
        </nav>

        {currentConfig.tools && currentConfig.tools.length > 0 && (
          <>
            <div style={{ margin: '1.4rem 0.55rem 0.55rem', borderTop: '1px solid var(--border-subtle)' }} />
            {!collapsed && (
              <div className="micro-label" style={{ padding: '0 0.55rem 0.55rem' }}>
                {currentConfig.toolTitle}
              </div>
            )}
            <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
              {renderNav(currentConfig.tools, 'tool')}
            </nav>
          </>
        )}
      </div>

      {/* Account tray */}
      <div style={{ padding: collapsed ? '0.7rem 0.5rem' : '0.8rem 0.9rem', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-inset)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'space-between', gap: '0.5rem' }}>
          {!collapsed && (
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
              <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.display_name}
              </span>
              <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--brand-primary)', fontWeight: 600, letterSpacing: '0.14em', marginTop: 2 }}>
                {TIER_LABEL[tier] || tier}
              </span>
            </div>
          )}
          <button
            onClick={() => { logout(); navigate('/login'); }}
            className="btn-ghost"
            style={{ padding: '0.4rem', color: 'var(--text-tertiary)' }}
            title="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div style={{ display: 'flex', minHeight: '100vh', width: '100%', background: 'var(--bg-base)' }}>
      {/* Desktop sidebar */}
      {sidebarNode}

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            zIndex: 70,
            backdropFilter: 'blur(2px)',
          }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ width: 252, height: '100vh' }}>
            {sidebarNode}
          </div>
        </div>
      )}

      {/* Main column */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
        {/* Operations strip */}
        <header
          style={{
            height: 56,
            padding: '0 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-surface)',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <SimulatedBadge />
            <ConnectionStatus state={connState} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
              UPDATES EVERY 30S
            </span>
            <ThemeToggle />
            <button
              className="btn-ghost"
              style={{ padding: '0.35rem', display: 'inline-flex' }}
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={16} />
            </button>
          </div>
        </header>

        {/* Canvas */}
        <main className="grid-canvas" style={{ flex: 1, padding: '1.6rem 1.75rem', overflowY: 'auto' }}>
          <div style={{ maxWidth: 1440, margin: '0 auto' }}>
            <PageTransition routeKey={location.pathname}>
              {children}
            </PageTransition>
          </div>
        </main>
      </div>
    </div>
  );
}
