import { describe, expect, it } from 'vitest';
import { dueReminders, weekKey } from './reminders';

const today = new Date('2026-11-30T05:00:00Z');
const at = (days: number) => new Date(today.getTime() + days * 86_400_000);
const r = (o: Partial<Parameters<typeof dueReminders>[0][number]> = {}) => ({ id: 'r1', name: 'CableGuard', status: 'ACTIVE', agreementEnd: null, bbbeeExpiry: null, documents: [], ...o });

describe('reseller reminders', () => {
  it('sends 60-day, 30-day and expiry reminders once each, most urgent first', () => {
    const docs = [{ id: 'd1', label: 'B-BBEE certificate', expiresAt: at(45) }, { id: 'd2', label: 'Tax clearance', expiresAt: at(10) }, { id: 'd3', label: 'Registration', expiresAt: at(-2) }, { id: 'd4', label: 'Other', expiresAt: at(200) }];
    const due = dueReminders([r({ documents: docs })], today, new Set());
    expect(due.map((d) => d.key)).toEqual(['doc:d1:60', 'doc:d2:30', 'doc:d3:expired']);
    expect(dueReminders([r({ documents: docs })], today, new Set(due.map((d) => d.key)))).toEqual([]);
  });
  it('a document already inside 30 days gets the 30-day reminder, not the 60-day one', () => {
    const due = dueReminders([r({ documents: [{ id: 'd2', label: 'Tax clearance', expiresAt: at(20) }] })], today, new Set());
    expect(due.map((d) => d.key)).toEqual(['doc:d2:30']);
  });
  it('flags renewal 90 days before an active agreement ends; ignores terminated resellers', () => {
    expect(dueReminders([r({ agreementEnd: at(80) })], today, new Set())[0]!.key).toMatch(/^agreement:r1:.*:90$/);
    expect(dueReminders([r({ agreementEnd: at(120) })], today, new Set())).toEqual([]);
    expect(dueReminders([r({ status: 'TERMINATED', documents: [{ id: 'x', label: 'X', expiresAt: at(5) }] })], today, new Set())).toEqual([]);
  });
  it('week key is the Monday', () => {
    expect(weekKey(new Date('2026-12-03T10:00:00Z'))).toBe('2026-11-30');
    expect(weekKey(new Date('2026-11-30T00:00:00Z'))).toBe('2026-11-30');
  });
});
