import { describe, expect, it } from 'vitest';
import { canChangeOwner, ownerProblem } from './ownership';

const deal = { ownerId: 'sam', isCurrentVersion: true };
const person = (id: string, role: 'ADMIN' | 'MANAGEMENT' | 'SALES', active = true) => ({ id, name: id, role, active });

describe('canChangeOwner', () => {
  it('lets the owner, Admin and Management hand a deal over', () => {
    expect(canChangeOwner({ id: 'sam', role: 'SALES' }, deal)).toBe(true);
    expect(canChangeOwner({ id: 'ann', role: 'ADMIN' }, deal)).toBe(true);
    expect(canChangeOwner({ id: 'max', role: 'MANAGEMENT' }, deal)).toBe(true);
  });
  it('stops other salespeople and archived versions', () => {
    expect(canChangeOwner({ id: 'kim', role: 'SALES' }, deal)).toBe(false);
    expect(canChangeOwner({ id: 'ann', role: 'ADMIN' }, { ...deal, isCurrentVersion: false })).toBe(false);
  });
});

describe('ownerProblem', () => {
  const direct = { ownerId: 'sam', reseller: null };
  const viaReseller = { ownerId: 'sam', reseller: { name: 'Acme', accountManagerId: 'kim' } };
  it('accepts any active user on a direct deal', () => {
    expect(ownerProblem(person('kim', 'SALES'), direct)).toBeNull();
  });
  it('rejects inactive users and the current owner', () => {
    expect(ownerProblem(person('kim', 'SALES', false), direct)).toMatch(/not an active user/);
    expect(ownerProblem(person('sam', 'SALES'), direct)).toMatch(/already owns/);
  });
  it('limits reseller deals to that reseller’s account manager, Admin and Management', () => {
    expect(ownerProblem(person('kim', 'SALES'), viaReseller)).toBeNull();
    expect(ownerProblem(person('lee', 'SALES'), viaReseller)).toMatch(/Acme/);
    expect(ownerProblem(person('max', 'MANAGEMENT'), viaReseller)).toBeNull();
  });
});
