import { config } from './config.js';
import { app } from './app.js';
import { prisma } from './db.js';
import { mailConfigured } from './lib/mailer.js';
import { cleanupExpired } from './modules/auth/session.js';

const port = Number(process.env.PORT) || 4000;

// Reminder: the seeded admin password (12345678) is for local testing only
const defaultPwUsers = await prisma.user.findMany({
  where: { isDefaultPassword: true, isActive: true },
  select: { username: true },
});
if (defaultPwUsers.length) {
  console.warn(
    `\n⚠️  DEFAULT PASSWORD IN USE for: ${defaultPwUsers.map((u) => u.username).join(', ')}\n` +
      '   Change it (My Account → Change password) BEFORE deploying to the VPS.\n',
  );
}
if (config.isProd && !mailConfigured()) console.warn('⚠️  SMTP is not configured: password reset emails cannot be sent.');
if (config.isProd && !config.cookieSecure) console.warn('⚠️  COOKIE_SECURE is off: use HTTPS in production.');

cleanupExpired().catch((e) => console.error('cleanup failed', e));
setInterval(() => cleanupExpired().catch((e) => console.error('cleanup failed', e)), 3600_000).unref();

app.listen(port, () => {
  console.log(`Shree Express Cargo API running on http://localhost:${port} (app origin: ${config.appOrigin})`);
});
