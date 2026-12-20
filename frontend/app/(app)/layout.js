// Logged-in software: top bar + login check
import AuthProvider from '@/components/AuthProvider';
import MobileTables from '@/components/MobileTables';

export default function AppLayout({ children }) {
  return (
    <AuthProvider>
      <MobileTables />
      {children}
    </AuthProvider>
  );
}
