import { describe, expect, it } from 'vitest';
import { can } from './permissions';

describe('permissions', () => {
  it('only Management approves deals — not Admin, not Sales', () => {
    expect(can('MANAGEMENT', 'deals.approve')).toBe(true);
    expect(can('ADMIN', 'deals.approve')).toBe(false);
    expect(can('SALES', 'deals.approve')).toBe(false);
  });
  it('only Admin edits settings; Management can view them', () => {
    expect(can('ADMIN', 'settings.edit')).toBe(true);
    expect(can('MANAGEMENT', 'settings.edit')).toBe(false);
    expect(can('MANAGEMENT', 'settings.view')).toBe(true);
    expect(can('SALES', 'settings.view')).toBe(false);
  });
  it('no role means no access', () => {
    expect(can(undefined, 'deals.create')).toBe(false);
  });
});
