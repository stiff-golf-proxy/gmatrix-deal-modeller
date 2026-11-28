import { describe, expect, it } from 'vitest';
import { cn } from '@/components/ui/cn';

describe('cn', () => {
  it('keeps a custom font size and a colour together', () => {
    expect(cn('text-subhead', 'text-accent-text')).toBe('text-subhead text-accent-text');
  });
  it('still resolves real conflicts', () => {
    expect(cn('text-subhead', 'text-body')).toBe('text-body');
  });
});
