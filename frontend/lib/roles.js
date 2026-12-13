// The three login types
export const LOGIN_TYPES = {
  admin: {
    role: 'ADMIN',
    title: 'Admin Login',
    short: 'Admin',
    icon: '🛡️',
    description: 'Owner / head office. Full control of all branches, clients, rates and settings.',
  },
  branch: {
    role: 'BRANCH',
    title: 'Branch Login',
    short: 'Branch',
    icon: '🏢',
    description: 'Branch staff. Bookings, manifests and deliveries for your own branch.',
  },
  client: {
    role: 'PARTY',
    title: 'Client Login',
    short: 'Client',
    icon: '👤',
    description: 'Business customers (account holders). See your shipments and bills.',
  },
};

export const ROLE_LABEL = { ADMIN: 'Admin', BRANCH: 'Branch', PARTY: 'Client' };

// First page after login
export function homeFor(role) {
  return role === 'PARTY' ? '/party' : '/dashboard';
}
