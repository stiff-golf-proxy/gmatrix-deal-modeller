import { Bot, Building, FileSignature, History, Palette, Plug, Scale, ShieldCheck, SlidersHorizontal, Tag, UserCircle, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { Permission } from '@/lib/auth/permissions';

export interface SettingsSection {
  slug: string;
  label: string;
  icon: LucideIcon;
  /** Who can see the section. Editing is always Admin-only except where noted (brief §3.1). */
  view?: Permission;
  summary: string;
  step?: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { slug: 'account', label: 'Your Account', icon: UserCircle, summary: 'Password, two-factor authentication and signed-in devices.' },
  { slug: 'users', label: 'Users & Roles', icon: Users, view: 'settings.view', summary: 'Users, roles, and which resellers each salesperson manages.' },
  { slug: 'approval-rules', label: 'Approval Rules', icon: Scale, view: 'settings.view', summary: 'Margin floor, peak cash limit and contract value threshold.', step: '8' },
  { slug: 'assumptions', label: 'Assumptions', icon: SlidersHorizontal, view: 'settings.view', summary: 'Default discount rate, VAT, escalation, stage probabilities and stalled-deal days.', step: '4' },
  { slug: 'overheads', label: 'Overheads', icon: Wallet, view: 'settings.view', summary: 'Monthly overhead lines, opening annuity book and the coverage target date.', step: '10' },
  { slug: 'products', label: 'Products & Pricing', icon: Tag, view: 'settings.view', summary: 'Catalogue, list prices and reseller price lists.', step: '3' },
  { slug: 'agreements', label: 'Agreements', icon: FileSignature, view: 'settings.view', summary: 'Agreement library, selection rules and field mapping.', step: '9' },
  { slug: 'draftsmith', label: 'DraftSmith Connection', icon: Plug, view: 'settings.view', summary: 'Tenant API key, webhook secret, connection test and sync log.', step: '9' },
  { slug: 'advisor', label: 'AI Advisor', icon: Bot, view: 'settings.view', summary: 'Model choice, business context prompt and monthly usage budget.', step: '11' },
  { slug: 'branding', label: 'Branding', icon: Palette, view: 'settings.view', summary: 'Logo, accent colour and proposal layout.', step: '7' },
  { slug: 'security', label: 'Security', icon: ShieldCheck, view: 'settings.view', summary: 'Mandatory two-factor for Admin and Management, session timeout.', step: '1' },
  { slug: 'audit', label: 'Audit Log', icon: History, view: 'audit.view', summary: 'Searchable history of every change, approval, conversion and send.', step: '8' },
];

export const COMPANY_ICON: LucideIcon = Building;
