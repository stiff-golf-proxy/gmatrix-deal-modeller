import { can, type Role } from '@/lib/auth/permissions';

type Actor = { id: string; role: Role };

/**
 * Who may hand a deal to someone else: its owner, or Admin and Management. Ownership isn't a deal
 * term, so this works at any stage (including approved or signed deals), but only on the live
 * version — archived versions follow it.
 */
export function canChangeOwner(user: Actor, deal: { ownerId: string; isCurrentVersion: boolean }): boolean {
  return deal.isCurrentVersion && (deal.ownerId === user.id || can(user.role, 'deals.viewAll'));
}

/**
 * Why a person can't take a deal over, or null if they can. A reseller deal needs an owner who can
 * see that reseller: Sales only see the resellers they are account manager for.
 */
export function ownerProblem(
  target: { id: string; name: string; role: Role; active: boolean },
  deal: { ownerId: string; reseller: { name: string; accountManagerId: string | null } | null },
): string | null {
  if (!target.active) return `${target.name} is not an active user.`;
  if (target.id === deal.ownerId) return `${target.name} already owns this deal.`;
  if (deal.reseller && !can(target.role, 'resellers.viewAll') && deal.reseller.accountManagerId !== target.id) {
    return `${target.name} can’t own this deal: it goes through ${deal.reseller.name}, and Sales can only own deals for resellers they manage.`;
  }
  return null;
}
