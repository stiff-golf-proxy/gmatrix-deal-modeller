/**
 * Transactional email via Resend (EMAIL_PROVIDER=resend) or Postmark (EMAIL_PROVIDER=postmark).
 * EMAIL_PROVIDER=log (or unset outside production) prints the message to the server log instead —
 * links only, never passwords. Production without a provider throws rather than silently dropping mail.
 */

export class EmailNotConfigured extends Error {
  constructor() {
    super('EMAIL_PROVIDER is not configured');
  }
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** True only when a real provider is configured — `log` prints to the server log and reaches nobody. */
export function emailDelivers(): boolean {
  return process.env.EMAIL_PROVIDER === 'resend' || process.env.EMAIL_PROVIDER === 'postmark';
}

export async function sendEmail(mail: Mail): Promise<void> {
  const provider = process.env.EMAIL_PROVIDER;
  const from = process.env.EMAIL_FROM ?? 'G Matrix <no-reply@example.com>';
  if (provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
    return;
  }
  if (provider === 'postmark') {
    const res = await fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: { 'X-Postmark-Server-Token': process.env.EMAIL_API_KEY ?? '', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ From: from, To: mail.to, Subject: mail.subject, TextBody: mail.text, HtmlBody: mail.html, MessageStream: 'outbound' }),
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
    return;
  }
  if (provider !== 'log' && process.env.NODE_ENV === 'production') throw new EmailNotConfigured();
  console.info(`\n[email:dev] To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
}

export function appUrl(path = ''): string {
  const base = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return `${base}${path}`;
}
