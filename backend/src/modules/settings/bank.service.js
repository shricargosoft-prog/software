// Our bank details, printed on the client bills. Kept in the settings table only:
// the code is in a public repository, so never write the account number in a file.
import { prisma } from '../../db.js';

// name -> [database key, label, longest, required]
const FIELDS = {
  accountName: ['bank_account_name', 'Account name', 100, true],
  accountNumber: ['bank_account_number', 'Account number', 18, true],
  ifsc: ['bank_ifsc', 'IFSC code', 11, true],
  bankName: ['bank_name', 'Bank name', 80, false],
  branch: ['bank_branch', 'Branch', 120, false],
};

// null = not entered yet
export async function getBank() {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(FIELDS).map(([key]) => key) } } });
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const bank = Object.fromEntries(Object.entries(FIELDS).map(([name, [key]]) => [name, saved[key] || '']));
  return bank.accountNumber ? bank : null;
}

export function validateBank(body = {}) {
  const errors = {};
  const values = {};
  for (const [name, [, label, max, required]] of Object.entries(FIELDS)) {
    let v = String(body?.[name] ?? '').trim().replace(/\s+/g, ' ');
    if (name === 'accountNumber') v = v.replace(/[ -]/g, '');
    if (name === 'ifsc') v = v.replace(/ /g, '').toUpperCase();
    if (!v && required) errors[name] = `${label} is required`;
    else if (name === 'accountNumber' && !/^\d{9,18}$/.test(v)) errors[name] = 'Account number must be 9 to 18 digits';
    else if (name === 'ifsc' && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v)) errors[name] = 'IFSC code has 11 characters, e.g. SBIN0001234 (the 5th is zero)';
    else if (v.length > max) errors[name] = `${label} is too long`;
    else values[name] = v;
  }
  return { errors, values };
}

export async function saveBank(values) {
  await prisma.$transaction(Object.entries(values).map(([name, value]) => {
    const [key] = FIELDS[name];
    return prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }));
  return getBank();
}
