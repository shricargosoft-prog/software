// Inserts default settings, the main hub branch, and the logins.
// Existing values are NOT overwritten, so running the seed again is safe.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_ADMIN_PASSWORD, hashPassword, isValidEmail, normalizeEmail } from '../src/lib/security.js';

const prisma = new PrismaClient();
const isProd = process.env.NODE_ENV === 'production';

const defaults = {
  volumetric_divisor: '27000',
  volumetric_multiplier: '6',
  gst_rate: '18',
  weight_round_step: '0.5', // chargeable weight rounded up to next 0.5 kg; '0' = off
  fuel_percent: '10', // fuel charge = freight × this %
};
for (const [key, value] of Object.entries(defaults)) {
  await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
}
console.log('Default settings ready');

// Main hub branch
let hub = await prisma.branch.findFirst({ where: { isHub: true } });
if (!hub) {
  hub = await prisma.branch.create({ data: { name: 'Ahmedabad Hub', code: 'AHD', city: 'Ahmedabad', state: 'Gujarat', isHub: true } });
  console.log('Main hub branch created: Ahmedabad Hub');
}

// The ONE admin.
// On the VPS set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env before seeding.
if (!(await prisma.user.findFirst({ where: { role: 'ADMIN' } }))) {
  const envPassword = process.env.ADMIN_PASSWORD;
  if (envPassword) {
    const email = normalizeEmail(process.env.ADMIN_EMAIL);
    if (!isValidEmail(email) || envPassword.length < 8 || envPassword === DEFAULT_ADMIN_PASSWORD) {
      throw new Error('ADMIN_EMAIL must be valid and ADMIN_PASSWORD at least 8 characters (not 12345678)');
    }
    const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
    await prisma.user.create({ data: { name: 'Admin', username, email, role: 'ADMIN', passwordHash: await hashPassword(envPassword) } });
    console.log(`Admin created: ${username}`);
  } else if (isProd) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env to create the admin on the server.');
  }
}

// LOCAL TESTING ONLY: one test login of each type, password 12345678.
// They are marked "must change password" and are never created on the live server.
if (!isProd) {
  const pw = await hashPassword(DEFAULT_ADMIN_PASSWORD);
  const testLogins = [];

  if (!(await prisma.user.findFirst({ where: { role: 'ADMIN' } }))) {
    await prisma.user.create({
      data: { name: 'Admin', username: 'admin', email: 'admin@shreeexpress.local', role: 'ADMIN', passwordHash: pw, isDefaultPassword: true },
    });
    testLogins.push('Admin  : admin');
  }
  if (!(await prisma.user.findUnique({ where: { branchId: hub.id } })) && !(await prisma.user.findUnique({ where: { username: 'ahmedabad' } }))) {
    await prisma.user.create({
      data: { name: hub.name, username: 'ahmedabad', role: 'BRANCH', branchId: hub.id, passwordHash: pw, isDefaultPassword: true },
    });
    testLogins.push('Branch : ahmedabad');
  }
  if (!(await prisma.user.findUnique({ where: { username: 'demotraders' } }))) {
    await prisma.user.create({
      data: {
        name: 'Demo Traders',
        username: 'demotraders',
        role: 'PARTY',
        passwordHash: pw,
        isDefaultPassword: true,
        party: { create: { name: 'Demo Traders', branchId: hub.id } },
      },
    });
    testLogins.push('Client : demotraders');
  }
  if (testLogins.length) {
    console.log(`LOCAL TEST logins created (password ${DEFAULT_ADMIN_PASSWORD}, change before deploying!):\n  ${testLogins.join('\n  ')}`);
  }
}

await prisma.$disconnect();
