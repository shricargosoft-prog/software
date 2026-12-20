import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transport = null;

export function mailConfigured() {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

// Sends an email via SMTP (Hostinger: smtp.hostinger.com, port 465).
// If SMTP is not set up yet (local testing), the email is printed in the terminal instead.
export async function sendMail({ to, cc, subject, text, attachments = [] }) {
  if (!mailConfigured()) {
    if (config.isProd) {
      console.error(`[mail] SMTP is not configured — could not send "${subject}" to ${to}`);
      return;
    }
    console.log(`\n========== EMAIL (not sent, SMTP not set up) ==========\nTo: ${to}${cc?.length ? `\nCc: ${cc}` : ''}\nSubject: ${subject}${attachments.map((a) => `\nAttached: ${a.filename}`).join('')}\n\n${text}\n=======================================================\n`);
    return;
  }
  transport ??= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
  await transport.sendMail({ from: config.smtp.from, to, cc, subject, text, attachments });
}
