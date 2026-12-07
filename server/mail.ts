import nodemailer from 'nodemailer';
import { formatMoney } from '../src/lib/money';
import type { SettingsData } from '../src/schemas/index';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function interpolateEmailTemplate(
  template: string,
  vars: {
    clientName: string;
    quotationNumber: string;
    amount: string;
    validUntil: string;
    link: string;
  },
): string {
  return template
    .replace(/\{\{clientName\}\}/g, vars.clientName)
    .replace(/\{\{quotationNumber\}\}/g, vars.quotationNumber)
    .replace(/\{\{amount\}\}/g, vars.amount)
    .replace(/\{\{validUntil\}\}/g, vars.validUntil)
    .replace(/\{\{link\}\}/g, vars.link);
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASSWORD?.trim(),
  );
}

export async function sendQuotationEmail(params: {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText: string;
  quotationNumber: string;
  clientName: string;
  grandTotal: number;
  currency: string;
  validUntil: string;
  shareUrl?: string;
  pdfBuffer: Buffer;
  pdfFilename: string;
  settings: SettingsData;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!isSmtpConfigured()) {
    return {
      ok: false,
      error:
        'SMTP is not configured on this server. Set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD in environment secrets to dispatch emails.',
    };
  }

  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      },
    });

    const formattedAmount = formatMoney(params.grandTotal, params.currency);
    const htmlParagraphs = escapeHtml(params.bodyText)
      .split(/\n{2,}/)
      .map((p) => `<p style="margin:0 0 14px;line-height:1.6;color:#334155;">${p.replace(/\n/g, '<br/>')}</p>`)
      .join('');

    const shareButtonHtml = params.shareUrl
      ? `<div style="margin:22px 0;">
           <a href="${escapeHtml(params.shareUrl)}" style="display:inline-block;background:#16A34A;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:6px;font-weight:600;font-size:14px;">
             View Quotation Online
           </a>
         </div>`
      : '';

    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
      <div style="background:#166534;padding:20px 24px;color:#ffffff;">
        <div style="font-size:16px;font-weight:700;letter-spacing:0.4px;">${escapeHtml(params.settings.profile.brandName)}</div>
        <div style="font-size:12px;color:#dcfce7;margin-top:4px;">Quotation ${escapeHtml(params.quotationNumber)} · ${escapeHtml(formattedAmount)}</div>
      </div>
      <div style="padding:24px;">
        ${htmlParagraphs}
        ${shareButtonHtml}
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          ${escapeHtml(params.settings.profile.name)} · ${escapeHtml(params.settings.profile.designation)}<br/>
          ${escapeHtml(params.settings.profile.mobile)} · ${escapeHtml(params.settings.profile.email)}<br/>
          ${escapeHtml(params.settings.profile.website)}
        </div>
      </div>
    </div>
  </body>
</html>`;

    const from =
      process.env.MAIL_FROM?.trim() ||
      `${params.settings.profile.brandName} <${params.settings.profile.email}>`;

    const info = await transporter.sendMail({
      from,
      to: params.to.join(', '),
      cc: params.cc?.length ? params.cc.join(', ') : undefined,
      bcc: params.bcc?.length ? params.bcc.join(', ') : undefined,
      subject: params.subject,
      text: params.bodyText,
      html,
      attachments: [
        {
          filename: params.pdfFilename,
          content: params.pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send email via SMTP',
    };
  }
}
