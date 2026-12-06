/** Booking notification emails. Pure: unit-tested with `deno test`. */
import type { NotificationRecord } from './push.ts';

/**
 * Notification types that are also emailed. Reviews, replies and declined chat requests stay in the app.
 * A chat sends at most one message email until the recipient has read it (see migration 016).
 * Account notices about a barber profile are sent even when booking emails are off.
 */
export const EMAIL_TYPES = new Set([
  'booking_requested',
  'booking_confirmed',
  'booking_declined',
  'booking_expired',
  'booking_cancelled',
  'booking_reminder',
  'review_request',
  'barber_approved',
  'barber_suspended',
  'chat_request',
  'chat_accepted',
  'chat_message',
]);
const ACCOUNT_NOTICES = new Set(['barber_approved', 'barber_suspended']);

export function shouldEmail(type: string, emailNotifications: boolean | null | undefined): boolean {
  if (!EMAIL_TYPES.has(type)) return false;
  return ACCOUNT_NOTICES.has(type) || emailNotifications !== false;
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** One line, no control characters: safe as an email subject. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

/** The site's origin when it is an https address, else ''. */
export function siteOrigin(raw: string | undefined): string {
  try {
    const u = new URL((raw ?? '').trim());
    return u.protocol === 'https:' ? u.origin : '';
  } catch {
    return '';
  }
}

const BUTTON: Record<string, string> = {
  booking_requested: 'Svara på förfrågan',
  review_request: 'Lämna en recension',
  barber_approved: 'Öppna Cutline',
  barber_suspended: 'Öppna Cutline',
  chat_request: 'Svara på förfrågan',
  chat_accepted: 'Öppna chatten',
  chat_message: 'Svara',
};

export function buildEmail(n: NotificationRecord, opts: { name?: string; site?: string }): Email {
  const site = siteOrigin(opts.site);
  const subject = oneLine(n.title).slice(0, 120) || 'Cutline';
  const firstName = oneLine(opts.name ?? '').split(' ')[0];
  const greeting = firstName ? `Hej ${firstName}!` : 'Hej!';
  const chat = n.type.startsWith('chat_') && n.conversation_id && /^[0-9a-f-]{36}$/i.test(n.conversation_id);
  const link = site ? (chat ? `${site}/chat/${n.conversation_id}` : `${site}/notifications`) : '';
  const button = BUTTON[n.type] ?? 'Visa bokningen';
  const footer = ACCOUNT_NOTICES.has(n.type)
    ? 'Du får det här mejlet eftersom det gäller ditt konto på Cutline.'
    : 'Du får det här mejlet om dina bokningar och meddelanden på Cutline. Du kan stänga av e-postnotiser under Profil.';

  const text = [greeting, '', subject, oneLine(n.body), ...(link ? ['', `${button}: ${link}`] : []), '', '—', footer].join('\n');

  const html = `<!doctype html>
<html lang="sv">
<body style="margin:0;padding:0;background:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;color:#18181b;">
<tr><td style="padding:28px 28px 8px;font-size:13px;font-weight:700;letter-spacing:3px;color:#0a0a0b;">CUTLINE</td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;color:#52525b;">${escapeHtml(greeting)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:22px;font-weight:700;line-height:1.3;">${escapeHtml(subject)}</td></tr>
<tr><td style="padding:10px 28px 0;font-size:16px;line-height:1.5;color:#3f3f46;">${escapeHtml(oneLine(n.body))}</td></tr>
${link ? `<tr><td style="padding:24px 28px 4px;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0a0a0b;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px;">${escapeHtml(button)}</a></td></tr>` : ''}
<tr><td style="padding:24px 28px 28px;font-size:12px;line-height:1.5;color:#a1a1aa;">${escapeHtml(footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { subject, html, text };
}
