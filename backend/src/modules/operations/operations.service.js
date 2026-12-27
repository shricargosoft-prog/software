// Moving parcels: outward (to another branch) -> inward -> DRS (out for delivery) or crossing (third-party transport) -> POD (delivered) or failed attempt.
// Only the branch that has the parcel can move it on.
import { prisma } from '../../db.js';
import { getHubBranch } from '../branches/branches.service.js';

export class OpsError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Shown on the public tracking page, so only these fixed reasons (never names or phone numbers)
export const FAIL_REASONS = ['Receiver not available', 'Premises closed', 'Address not found', 'Receiver refused', 'Receiver asked for another day', 'Payment not ready', 'Other reason'];

const READY = ['BOOKED', 'INWARD', 'DELIVERY_FAILED']; // in the godown: can be sent or delivered
const atBranch = (id) => ({ OR: [{ currentBranchId: id }, { currentBranchId: null, branchId: id }] });
const place = (b) => `${b.city}, ${b.state}`;
const PREFIX = { DRS: 'DRS', CROSSING: 'CRS', OUTWARD: 'OUT' };
export const manifestNumber = (m) => `${PREFIX[m.type] || 'OUT'}-${String(m.id).padStart(4, '0')}`;
const AWAY = ['OUT_FOR_DELIVERY', 'CROSSING']; // with the delivery person or the transport: waiting for POD
const DELIVERY = ['DRS', 'CROSSING'];

const docketSelect = {
  id: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, destState: true, totalBoxes: true, actualWeight: true,
  toPay: true, grandTotal: true, currentStatus: true, branchId: true, currentBranchId: true,
  branch: { select: { name: true, city: true } }, currentBranch: { select: { name: true } },
};
// What every branch handling the parcel may see (no sender, no bill amounts except To Pay cash to collect)
const card = (b) => ({
  id: b.id, docketNumber: b.docketNumber, bookingDate: b.bookingDate, receiverName: b.receiverName, destCity: b.destCity, destState: b.destState,
  boxes: b.totalBoxes, weight: Number(b.actualWeight), collect: b.toPay ? Number(b.grandTotal) : 0, status: b.currentStatus, from: b.branch?.city || '',
});

// Branch login: always its own branch. Admin: the chosen one, otherwise the hub.
export async function opsBranch(value, user) {
  const id = user.role === 'BRANCH' ? user.branch?.id ?? -1 : Number(value);
  const branch = user.role === 'ADMIN' && !value ? await getHubBranch() : Number.isInteger(id) && id > 0 ? await prisma.branch.findUnique({ where: { id } }) : null;
  if (!branch) throw new OpsError('Branch not found');
  return branch;
}

async function findDocket(text) {
  const docketNumber = String(text || '').trim().slice(0, 60);
  if (!docketNumber) throw new OpsError('Scan or type a docket number');
  const found = await prisma.booking.findMany({ where: { docketNumber: { equals: docketNumber, mode: 'insensitive' } }, select: docketSelect, take: 5 });
  const b = found.find((x) => x.docketNumber === docketNumber) || found[0];
  if (!b) throw new OpsError(`Docket ${docketNumber} not found`, 404);
  return b;
}

// Why this docket cannot go on an outward manifest / DRS of this branch ('' = it can)
export function whyNotReady(b, branchId) {
  const no = `Docket ${b.docketNumber}`;
  const holder = b.currentBranchId ?? b.branchId;
  if (b.currentStatus === 'DELIVERED') return `${no} is already delivered`;
  if (b.currentStatus === 'CANCELLED') return `${no} is cancelled`;
  if (b.currentStatus === 'OUT_FOR_DELIVERY') return `${no} is already out for delivery`;
  if (b.currentStatus === 'CROSSING') return `${no} is already handed to a transport (crossing)`;
  if (b.currentStatus === 'OUTWARD') return `${no} is in transit. Do its Inward first`;
  if (holder !== branchId) return `${no} is at ${b.currentBranch?.name || b.branch?.name || 'another branch'}, not here`;
  return '';
}

export async function readyDocket(text, branch) {
  const b = await findDocket(text);
  const problem = whyNotReady(b, branch.id);
  if (problem) throw new OpsError(problem);
  return card(b);
}

export async function readyList(branch) {
  const rows = await prisma.booking.findMany({
    where: { currentStatus: { in: READY }, ...atBranch(branch.id) }, select: docketSelect, orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }], take: 300,
  });
  return rows.map(card);
}

const text = (v, max = 80) => String(v ?? '').trim().slice(0, max) || null;

// Outward manifest or DRS: all dockets move together, or none
export async function createManifest(type, body, branch, user) {
  const ids = [...new Set(Array.isArray(body.bookingIds) ? body.bookingIds.map(Number) : [])];
  if (!ids.length || ids.some((n) => !Number.isInteger(n) || n < 1)) throw new OpsError('Scan at least one docket');
  if (ids.length > 500) throw new OpsError('At most 500 dockets at a time');
  const personName = text(body.personName);
  const partnerName = type === 'CROSSING' ? text(body.partnerName) : null;
  let charge = null;
  let toBranch = null;
  if (type === 'OUTWARD') {
    const id = Number(body.toBranchId);
    toBranch = Number.isInteger(id) && id > 0 ? await prisma.branch.findUnique({ where: { id } }) : null;
    if (!toBranch?.isActive) throw new OpsError('Select the branch to send to');
    if (toBranch.id === branch.id) throw new OpsError('Select another branch, not your own');
  } else if (type === 'CROSSING') {
    if (!partnerName) throw new OpsError('Enter the transport name');
    if (body.charge !== undefined && body.charge !== null && String(body.charge).trim() !== '') {
      charge = Number(body.charge);
      if (!Number.isFinite(charge) || charge < 0 || charge > 10_000_000) throw new OpsError('Enter a correct crossing charge');
      charge = Math.round(charge * 100) / 100;
    }
  } else if (!personName) throw new OpsError('Enter the delivery person name');

  return prisma.$transaction(async (tx) => {
    const bookings = await tx.booking.findMany({ where: { id: { in: ids } }, select: docketSelect });
    if (bookings.length !== ids.length) throw new OpsError('A docket was deleted meanwhile. Remove it and try again', 409);
    const problem = bookings.map((b) => whyNotReady(b, branch.id)).find(Boolean);
    if (problem) throw new OpsError(problem, 409);
    const status = { DRS: 'OUT_FOR_DELIVERY', CROSSING: 'CROSSING' }[type] || 'OUTWARD';
    // the same conditions again: another counter may have moved a docket in this very moment
    const { count } = await tx.booking.updateMany({
      where: { id: { in: ids }, currentStatus: { in: READY }, ...atBranch(branch.id) }, data: { currentStatus: status, currentBranchId: branch.id },
    });
    if (count !== ids.length) throw new OpsError('A docket was moved by someone else. Please check and try again', 409);
    // public tracking: a crossing never names the transport
    await tx.trackingEvent.createMany({
      data: ids.map((bookingId) => ({ bookingId, status, location: place(branch), note: toBranch ? `Sent to ${toBranch.city}` : null, createdById: user.id })),
    });
    const m = await tx.manifest.create({
      data: {
        type, branchId: branch.id, toBranchId: toBranch?.id ?? null, personName, phone: text(body.phone, 30), vehicleNumber: text(body.vehicleNumber, 30), createdById: user.id,
        partnerName, partnerLr: type === 'CROSSING' ? text(body.partnerLr, 60) : null, partnerCity: type === 'CROSSING' ? text(body.partnerCity, 60) : null, charge,
        items: { create: ids.map((bookingId) => ({ bookingId })) },
      },
    });
    return { id: m.id, number: manifestNumber(m), count: ids.length };
  }, { timeout: 15_000 });
}

export async function recentManifests(type, branch) {
  const rows = await prisma.manifest.findMany({
    where: { type, branchId: branch.id }, orderBy: { id: 'desc' }, take: 20,
    select: { id: true, type: true, createdAt: true, personName: true, vehicleNumber: true, partnerName: true, partnerLr: true, partnerCity: true, charge: true, toBranch: { select: { name: true } }, items: { select: { receivedAt: true, booking: { select: { currentStatus: true } } } } },
  });
  return rows.map(({ items, ...m }) => ({
    ...m, charge: m.charge === null ? null : Number(m.charge), number: manifestNumber(m), count: items.length,
    done: items.filter((i) => (DELIVERY.includes(type) ? i.booking.currentStatus === 'DELIVERED' : i.receivedAt)).length,
  }));
}

const undoSelect = { id: true, docketNumber: true, branchId: true, currentBranchId: true, trackingEvents: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, status: true, createdAt: true } } };

// Undoes "out for delivery" / "crossing": the parcel is in the godown again with its earlier status, and that tracking step is removed
async function backToGodown(tx, b, from = 'OUT_FOR_DELIVERY') {
  const step = b.trackingEvents.find((e) => e.status === from);
  const status = b.trackingEvents.find((e) => READY.includes(e.status))?.status || (b.currentBranchId && b.currentBranchId !== b.branchId ? 'INWARD' : 'BOOKED');
  const { count } = await tx.booking.updateMany({ where: { id: b.id, currentStatus: from }, data: { currentStatus: status } });
  if (!count) throw new OpsError(`Docket ${b.docketNumber} was just updated by someone else. Please try again`, 409);
  if (step) await tx.trackingEvent.delete({ where: { id: step.id } });
  return status;
}

// Deletes a DRS or crossing made by mistake. Parcels still out for delivery / with the transport go back to the godown as
// they were before (that tracking step is removed too); delivered and failed ones keep their status and POD.
export async function deleteDrs(id, user) {
  return prisma.$transaction(async (tx) => {
    const m = Number.isInteger(id) && id > 0
      ? await tx.manifest.findFirst({ where: { id, type: { in: DELIVERY }, ...(user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {}) }, select: { id: true, type: true } })
      : null;
    if (!m) throw new OpsError('Not found. It may be deleted already', 404);
    const from = m.type === 'CROSSING' ? 'CROSSING' : 'OUT_FOR_DELIVERY';
    const out = await tx.booking.findMany({
      where: {
        currentStatus: from,
        // a later DRS / crossing has the parcel now: leave it there
        manifestItems: { some: { manifestId: id }, none: { manifestId: { gt: id }, manifest: { type: { in: DELIVERY } } } },
      },
      select: undoSelect,
    });
    for (const b of out) await backToGodown(tx, b, from);
    await tx.manifest.delete({ where: { id } });
    return { number: manifestNumber(m), returned: out.length };
  }, { timeout: 30_000 });
}

// For the printed sheet
export async function getManifest(id, user) {
  const own = user.role === 'BRANCH' ? { OR: [{ branchId: user.branch?.id ?? -1 }, { toBranchId: user.branch?.id ?? -1 }] } : {};
  const m = await prisma.manifest.findFirst({
    where: { id, ...own },
    include: { branch: { select: { name: true, city: true, state: true, phone: true } }, toBranch: { select: { name: true, city: true, state: true } }, items: { orderBy: { id: 'asc' }, select: { booking: { select: docketSelect } } } },
  });
  if (!m) throw new OpsError('Manifest not found', 404);
  return { ...m, charge: m.charge === null ? null : Number(m.charge), number: manifestNumber(m), items: m.items.map((i) => card(i.booking)) };
}

// Manifests on the way to this branch (with what is still missing), and parcels that came here by mistake
export async function incoming(branch) {
  const select = {
    id: true, type: true, createdAt: true, personName: true, vehicleNumber: true, branch: { select: { name: true } },
    items: { orderBy: { id: 'asc' }, select: { receivedAt: true, receivedBranchId: true, booking: { select: docketSelect } } },
  };
  const here = { type: 'OUTWARD', toBranchId: branch.id };
  const [pending, finished, extra] = await Promise.all([
    prisma.manifest.findMany({ where: { ...here, items: { some: { receivedAt: null } } }, orderBy: { id: 'desc' }, take: 100, select }),
    prisma.manifest.findMany({ where: { ...here, items: { some: {}, every: { receivedAt: { not: null } } } }, orderBy: { id: 'desc' }, take: 10, select }),
    prisma.manifestItem.findMany({
      where: { receivedBranchId: branch.id, manifest: { toBranchId: { not: branch.id } } }, orderBy: { receivedAt: 'desc' }, take: 20,
      select: { receivedAt: true, booking: { select: docketSelect }, manifest: { select: { id: true, type: true, toBranch: { select: { name: true } } } } },
    }),
  ]);
  return {
    manifests: [...pending, ...finished].map((m) => ({
      ...m, number: manifestNumber(m),
      items: m.items.map((i) => ({ ...card(i.booking), receivedAt: i.receivedAt, elsewhere: Boolean(i.receivedAt && i.receivedBranchId !== branch.id) })),
    })),
    extra: extra.map((i) => ({ ...card(i.booking), receivedAt: i.receivedAt, number: manifestNumber(i.manifest), meantFor: i.manifest.toBranch?.name })),
  };
}

// One scan = one parcel received
export async function receive(docket, branch, user) {
  const b = await findDocket(docket);
  if (b.currentStatus !== 'OUTWARD') {
    const here = (b.currentBranchId ?? b.branchId) === branch.id;
    if (b.currentStatus === 'INWARD' && here) throw new OpsError(`Docket ${b.docketNumber} is already received here`);
    if (b.currentStatus === 'BOOKED') throw new OpsError(`Docket ${b.docketNumber} was not sent yet. ${b.branch?.name || 'The booking branch'} must make its Outward first`);
    throw new OpsError(whyNotReady(b, branch.id) || `Docket ${b.docketNumber} is already here`);
  }
  const item = await prisma.manifestItem.findFirst({
    where: { bookingId: b.id, receivedAt: null, manifest: { type: 'OUTWARD' } }, orderBy: { id: 'desc' },
    select: { id: true, manifest: { select: { id: true, type: true, toBranchId: true, branchId: true, toBranch: { select: { name: true } } } } },
  });
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.booking.updateMany({ where: { id: b.id, currentStatus: 'OUTWARD' }, data: { currentStatus: 'INWARD', currentBranchId: branch.id } });
    if (!count) throw new OpsError(`Docket ${b.docketNumber} was just received by someone else`, 409);
    if (item) await tx.manifestItem.update({ where: { id: item.id }, data: { receivedAt: new Date(), receivedBranchId: branch.id } });
    await tx.trackingEvent.create({ data: { bookingId: b.id, status: 'INWARD', location: place(branch), createdById: user.id } });
  });
  const extra = Boolean(item && item.manifest.toBranchId !== branch.id);
  return { docket: { ...card(b), status: 'INWARD' }, number: item ? manifestNumber(item.manifest) : null, extra, meantFor: extra ? item.manifest.toBranch?.name : null };
}

// The DRS / crossing that has the parcel now: its number and who took it
const sheetSelect = { where: { manifest: { type: { in: DELIVERY } } }, orderBy: { id: 'desc' }, take: 1, select: { manifest: { select: { id: true, type: true, personName: true, partnerName: true, partnerLr: true } } } };
const sheet = (m) => ({ drs: m ? manifestNumber(m) : '', personName: (m?.type === 'CROSSING' ? m.partnerName : m?.personName) || '', partnerLr: m?.partnerLr || '' });

// Parcels with the delivery person or the crossing transport now, waiting for POD
export async function outForDelivery(branch) {
  const rows = await prisma.booking.findMany({
    where: { currentStatus: { in: AWAY }, ...atBranch(branch.id) }, orderBy: { updatedAt: 'desc' }, take: 300,
    select: { ...docketSelect, manifestItems: sheetSelect },
  });
  return rows.map((b) => ({ ...card(b), ...sheet(b.manifestItems[0]?.manifest) }));
}

// Work still to do, for the dashboard and its lists. branchId = the branch that has the parcel now (null = all).
//   drs: in a godown, not on a DRS yet (the same parcels as "In this godown" on the DRS page)
//   pod: out for delivery or crossing, POD photo not uploaded yet
// Every open docket counts, whatever month it was booked in.
export const PENDING = ['drs', 'pod'];
export const pendingWhere = (type, branchId) => ({ currentStatus: { in: type === 'pod' ? AWAY : READY }, ...(branchId ? atBranch(branchId) : {}) });

export async function pendingCounts(branchId) {
  const [drs, pod] = await Promise.all(PENDING.map((type) => prisma.booking.count({ where: pendingWhere(type, branchId) })));
  return { drs, pod };
}

const PENDING_MAX = 500;
export async function pendingList(type, branchId) {
  const [counts, rows] = await Promise.all([
    pendingCounts(branchId),
    prisma.booking.findMany({
      where: pendingWhere(type, branchId), orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }], take: PENDING_MAX,
      select: {
        ...docketSelect,
        trackingEvents: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { createdAt: true } },
        manifestItems: sheetSelect,
      },
    }),
  ]);
  const dockets = rows.map((b) => {
    const m = type === 'pod' ? b.manifestItems[0]?.manifest : null;
    return {
      ...card(b), at: { id: b.currentBranchId ?? b.branchId, name: b.currentBranch?.name || b.branch?.name || '' },
      since: b.trackingEvents[0]?.createdAt ?? b.bookingDate, ...sheet(m),
    };
  });
  return { counts, dockets };
}

// Last parcels this branch delivered, to check or change the POD photo
export async function lastDelivered(branch) {
  const rows = await prisma.booking.findMany({
    where: { currentStatus: 'DELIVERED', pod: { isNot: null }, ...atBranch(branch.id) }, orderBy: { pod: { createdAt: 'desc' } }, take: 20,
    select: { ...docketSelect, pod: { select: { receivedBy: true, createdAt: true } } },
  });
  return rows.map((b) => ({ ...card(b), receivedBy: b.pod.receivedBy || '', podAt: b.pod.createdAt }));
}

// A docket this login may finish: branch = the parcel is with it
async function heldDocket(id, user) {
  const b = Number.isInteger(id) && id > 0
    ? await prisma.booking.findFirst({
        where: { id, ...(user.role === 'BRANCH' ? atBranch(user.branch?.id ?? -1) : {}) },
        select: { id: true, docketNumber: true, currentStatus: true, currentBranch: { select: { city: true, state: true } }, branch: { select: { city: true, state: true } }, originState: true },
      })
    : null;
  if (!b) throw new OpsError('Docket not found', 404);
  const at = b.currentBranch || b.branch;
  return { ...b, location: at ? place(at) : b.originState };
}

async function finish(tx, b, status, note, user) {
  const { count } = await tx.booking.updateMany({ where: { id: b.id, currentStatus: { in: AWAY } }, data: { currentStatus: status } });
  if (!count) throw new OpsError(`Docket ${b.docketNumber} is not out for delivery. Make its DRS or crossing first`, 409);
  await tx.trackingEvent.create({ data: { bookingId: b.id, status, location: b.location, note, createdById: user.id } });
}

export async function failDelivery(id, reason, user) {
  if (!FAIL_REASONS.includes(reason)) throw new OpsError('Select the reason');
  const b = await heldDocket(id, user);
  await prisma.$transaction((tx) => finish(tx, b, 'DELIVERY_FAILED', reason, user));
}

export const isJpeg = (buf) => Buffer.isBuffer(buf) && buf.length > 100 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

// POD photo uploaded = delivered. On a delivered docket it replaces the photo (a blurred or wrong one).
export async function savePod(id, image, receivedBy, user) {
  if (!isJpeg(image)) throw new OpsError('Choose a photo of the POD');
  const b = await heldDocket(id, user);
  const replace = b.currentStatus === 'DELIVERED';
  const name = text(receivedBy);
  const data = { image, createdById: user.id, ...(name ? { receivedBy: name } : {}) }; // a new photo alone keeps the saved name
  await prisma.$transaction(async (tx) => {
    if (!replace) await finish(tx, b, 'DELIVERED', null, user);
    await tx.pod.upsert({ where: { bookingId: b.id }, create: { bookingId: b.id, ...data }, update: { ...data, createdAt: new Date() } });
  });
  return { docketNumber: b.docketNumber, replaced: replace };
}

// Deletes a wrong POD. POD = delivered, so the parcel is out for delivery (or with the crossing transport) again; the
// Delivered tracking step goes too. Its DRS / crossing was deleted meanwhile: then it goes to the godown, otherwise
// no sheet would hold it and no new one could take it.
export async function deletePod(id, user) {
  const b = await heldDocket(id, user);
  const status = await prisma.$transaction(async (tx) => {
    const before = await tx.trackingEvent.findFirst({ where: { bookingId: b.id, status: { in: AWAY } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { status: true } });
    const away = before?.status || 'OUT_FOR_DELIVERY';
    const { count } = await tx.booking.updateMany({ where: { id: b.id, currentStatus: 'DELIVERED', pod: { isNot: null } }, data: { currentStatus: away } });
    if (!count) throw new OpsError(`Docket ${b.docketNumber} has no POD. It may be deleted already`, 404);
    await tx.pod.delete({ where: { bookingId: b.id } });
    const step = await tx.trackingEvent.findFirst({ where: { bookingId: b.id, status: 'DELIVERED' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
    if (step) await tx.trackingEvent.delete({ where: { id: step.id } });
    const now = await tx.booking.findUnique({ where: { id: b.id }, select: undoSelect });
    const sentOut = now.trackingEvents.find((e) => e.status === away)?.createdAt;
    // the DRS / crossing of this delivery is made together with its tracking step; older ones (failed attempts) do not count
    const drs = await tx.manifest.findFirst({
      where: { type: away === 'CROSSING' ? 'CROSSING' : 'DRS', items: { some: { bookingId: b.id } }, ...(sentOut ? { createdAt: { gte: new Date(sentOut.getTime() - 5000) } } : {}) }, select: { id: true },
    });
    return drs ? away : backToGodown(tx, now, away);
  });
  return { docketNumber: b.docketNumber, status };
}

// The booking branch and the delivering branch can open it
export function getPod(id, user) {
  const mine = user.branch?.id ?? -1;
  return prisma.pod.findFirst({ where: { bookingId: id, ...(user.role === 'BRANCH' ? { booking: { OR: [{ branchId: mine }, { currentBranchId: mine }] } } : {}) }, select: { image: true } });
}
