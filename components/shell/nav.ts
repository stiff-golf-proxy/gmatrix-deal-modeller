import { Briefcase, Building2, Gauge, KanbanSquare, Layers, Network, Package, Settings, ShieldCheck, Tag, Users, type LucideIcon } from 'lucide-react';
import type { Permission } from '@/lib/auth/permissions';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
  /** Highlight for every page under this path (when href is a sub-page, e.g. /strategy/network). */
  section?: string;
}

// Sidebar order from brief §12.3.
export const NAV: NavItem[] = [
  { href: '/', label: 'Overview', icon: Gauge },
  { href: '/pipeline', label: 'Pipeline', icon: KanbanSquare },
  { href: '/deals', label: 'Deals', icon: Briefcase },
  { href: '/programmes', label: 'Opportunities', icon: Layers },
  { href: '/strategy/network', section: '/strategy', label: 'Strategy', icon: Network, permission: 'strategy.view' },
  { href: '/approvals', label: 'Approvals', icon: ShieldCheck, permission: 'deals.viewAll' },
  { href: '/resellers', label: 'Resellers', icon: Building2 },
  { href: '/products', label: 'Products', icon: Package },
  { href: '/price-list', label: 'Price list', icon: Tag },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
];
