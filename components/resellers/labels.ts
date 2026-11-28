export const STATUS_LABEL: Record<string, string> = { PROSPECT: 'Prospect', ACTIVE: 'Active', SUSPENDED: 'Suspended', TERMINATED: 'Terminated' };
export const statusTone = (s: string | null) => (s === 'ACTIVE' ? 'positive' : s === 'SUSPENDED' ? 'caution' : s === 'TERMINATED' ? 'negative' : 'neutral') as 'positive' | 'caution' | 'negative' | 'neutral';
export const FLAG_LABEL: Record<string, string> = { BELOW_TARGET: 'Below target', FALLING_ANNUITY_SHARE: 'Annuity share falling', INACTIVE: 'No activity in 90 days' };
export const DOC_TYPE_LABEL: Record<string, string> = { agreement: 'Reseller agreement', renewal: 'Renewal agreement', addendum: 'Addendum', bbbee: 'B-BBEE certificate', registration: 'Company registration', tax_clearance: 'Tax clearance', other: 'Other' };
export const NOTE_KIND_LABEL: Record<string, string> = { note: 'Note', meeting: 'Meeting', review: 'Review', issue: 'Issue' };
