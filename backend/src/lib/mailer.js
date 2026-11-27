/** Transactional email through Brevo's HTTP API, wrapped in the CUAITS branded template. */
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export const mailReady = () => Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM_ADDRESS);

export const appUrl = () => (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || 'https://cuaits.onrender.com').split(',')[0].trim().replace(/\/$/, '');

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));

export function emailTemplate({ heading, paragraphs = [], code, button, footnote }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.6;color:#334155">${escapeHtml(p)}</p>`).join('');
  const codeBlock = code ? `<div style="margin:20px 0;padding:18px;border-radius:12px;background:#eff6ff;text-align:center;font:700 32px/1.2 'Courier New',monospace;letter-spacing:8px;color:#0b2a5b">${escapeHtml(code)}</div>` : '';
  const action = button ? `<p style="margin:24px 0;text-align:center"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:13px 28px;border-radius:10px;background:#0b2a5b;color:#ffffff;font-weight:700;text-decoration:none">${escapeHtml(button.label)}</a></p>` : '';
  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td align="center" style="background:#0b2a5b;padding:26px 20px">
<img src="${escapeHtml(appUrl())}/logo.jpeg" width="64" height="64" alt="CUAITS logo" style="border-radius:50%;background:#ffffff;display:block;margin:0 auto 10px">
<div style="color:#ffffff;font-size:22px;font-weight:800;letter-spacing:2px">CUAITS</div></td></tr>
<tr><td style="padding:30px 28px"><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">${escapeHtml(heading)}</h1>${body}${codeBlock}${action}
${footnote ? `<p style="margin:20px 0 0;font-size:13px;color:#64748b">${escapeHtml(footnote)}</p>` : ''}</td></tr>
<tr><td align="center" style="padding:16px;background:#f8fafc;font-size:12px;color:#94a3b8">CUAITS &middot; This is an automated message.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail({ to, subject, ...content }) {
  if (process.env.NODE_ENV === 'test') return { skipped: true };
  if (!mailReady()) throw Object.assign(new Error('Email delivery is not configured.'), { status: 503 });
  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: process.env.EMAIL_FROM_NAME || 'CUAITS', email: process.env.EMAIL_FROM_ADDRESS },
      to: [{ email: to }],
      subject,
      htmlContent: emailTemplate({ heading: subject, ...content }),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    console.error(`Brevo rejected an email (${response.status}): ${detail.code || detail.message || 'unknown error'}`);
    throw Object.assign(new Error('We could not send the email. Please try again shortly.'), { status: 502 });
  }
  return { sent: true };
}
