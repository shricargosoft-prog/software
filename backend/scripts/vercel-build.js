// Runs on Vercel at every backend deploy (package.json "vercel-build"), so no terminal is needed:
// 1. Prisma client  2. create / update the tables  3. settings + the ONE admin (only if none exists).
// The admin comes from ADMIN_USERNAME / ADMIN_EMAIL / ADMIN_PASSWORD; no test logins in production.
import { execSync } from 'node:child_process';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Connect the Neon database to this Vercel project first.');
  process.exit(1);
}
// Migrations need a direct (not pooled) connection when the database offers one (Neon does)
const directUrl =
  process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DIRECT_URL || process.env.DATABASE_URL;

const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });
run('npx prisma generate');
run('npx prisma migrate deploy', { DATABASE_URL: directUrl });
run('node prisma/seed.js', { NODE_ENV: 'production' });
