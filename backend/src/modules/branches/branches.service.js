import { prisma } from '../../db.js';

export function getHubBranch() {
  return prisma.branch.findFirst({ where: { isHub: true }, orderBy: { id: 'asc' } });
}

// Which branch a booking made by this user belongs to.
// Branch login → its own branch. Admin → the main hub.
export async function bookingBranchFor(user) {
  if (user.role === 'BRANCH' && user.branch) return prisma.branch.findUnique({ where: { id: user.branch.id } });
  if (user.role === 'ADMIN') return getHubBranch();
  return null;
}
