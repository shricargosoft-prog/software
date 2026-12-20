// Our stamp + signature for the client bills. Kept in the settings table only:
// the code is in a public repository, so never save this picture in a file there.
import { prisma } from '../../db.js';

const KEY = 'bill_stamp';
const MAX_BYTES = 600_000; // the request limit of the API is 1 MB
const START = { png: '89504e470d0a1a0a', jpeg: 'ffd8ff' };

// Data URL of the picture, null = not added yet
export async function getStamp() {
  return (await prisma.setting.findUnique({ where: { key: KEY } }))?.value || null;
}

// Error text, or null when it really is a PNG or JPG picture of a sensible size
export function stampError(image) {
  const m = typeof image === 'string' && /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!m) return 'Choose a PNG or JPG picture';
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.toString('hex', 0, 8).startsWith(START[m[1]])) return 'Choose a PNG or JPG picture';
  if (bytes.length > MAX_BYTES) return 'This picture is too large';
  return null;
}

export async function saveStamp(image) {
  await prisma.setting.upsert({ where: { key: KEY }, update: { value: image }, create: { key: KEY, value: image } });
}

export async function removeStamp() {
  await prisma.setting.deleteMany({ where: { key: KEY } });
}
