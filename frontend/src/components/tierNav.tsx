import type { ReactNode } from 'react';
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
} from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: ReactNode;
  badge?: string;
}

export interface TierNavConfig {
  suiteTitle: string;
  links: NavItem[];
  toolTitle?: string;
  tools?: NavItem[];
}

/**
 * The per-tier page catalog — one source of truth shared by the sidebar
 * (DashboardLayout) and the Ctrl+K command palette.
 */
export const TIER_NAV: Record<string, TierNavConfig> = {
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
