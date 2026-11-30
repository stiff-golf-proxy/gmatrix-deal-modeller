/**
 * Which reseller reminders are due (brief §9.1, §9.2). Pure: records in, reminders out.
 * Documents: 60 and 30 days before expiry, and once on expiry. Agreements: 90 days before the end
 * date (renewal), and once on expiry. Each has a stable key so it is emailed only once.
 */

export interface ReminderReseller {
  id: string;
  name: string;
  status: string;
  agreementEnd: Date | null;
  bbbeeExpiry: Date | null;
  documents: { id: string; label: string; expiresAt: Date | null }[];
}

export interface DueReminder {
  key: string;
  resellerId: string;
  resellerName: string;
  line: string;
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function dueReminders(resellers: ReminderReseller[], today: Date, alreadySent: Set<string>): DueReminder[] {
  const out: DueReminder[] = [];
  const push = (r: ReminderReseller, key: string, line: string) => {
    if (!alreadySent.has(key)) out.push({ key, resellerId: r.id, resellerName: r.name, line });
  };
  for (const r of resellers) {
    if (r.status === 'TERMINATED') continue;
    for (const d of r.documents) {
      if (!d.expiresAt) continue;
      const days = Math.ceil((d.expiresAt.getTime() - today.getTime()) / DAY);
      // Only the most urgent stage that hasn't been sent: no 60-day mail for a document already inside 30 days.
      if (days < 0) push(r, `doc:${d.id}:expired`, `${d.label} expired on ${iso(d.expiresAt)}.`);
      else if (days <= 30) push(r, `doc:${d.id}:30`, `${d.label} expires on ${iso(d.expiresAt)} (in ${days} day${days === 1 ? '' : 's'}).`);
      else if (days <= 60) push(r, `doc:${d.id}:60`, `${d.label} expires on ${iso(d.expiresAt)} (in ${days} days).`);
    }
    if (r.agreementEnd && r.status === 'ACTIVE') {
      const days = Math.ceil((r.agreementEnd.getTime() - today.getTime()) / DAY);
      if (days < 0) push(r, `agreement:${r.id}:${iso(r.agreementEnd)}:expired`, `The reseller agreement ended on ${iso(r.agreementEnd)}.`);
      else if (days <= 90) push(r, `agreement:${r.id}:${iso(r.agreementEnd)}:90`, `The reseller agreement ends on ${iso(r.agreementEnd)} — generate the renewal from the profile.`);
    }
  }
  return out;
}

/** Monday of the week containing `d` (UTC), for one digest per week. */
export const weekKey = (d: Date) => iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY));
