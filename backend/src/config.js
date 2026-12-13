import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const appOrigin = (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '');

export const config = {
  isProd,
  // The address people open in the browser. Passkeys only work on this exact origin.
  appOrigin,
  rpID: process.env.RP_ID || new URL(appOrigin).hostname,
  rpName: process.env.RP_NAME || 'Shree Express Cargo',
  sessionHours: Number(process.env.SESSION_HOURS) || 12,
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  },
};
