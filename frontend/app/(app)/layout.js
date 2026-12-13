// Logged-in software: top bar + login check
import AuthProvider from '@/components/AuthProvider';

export default function AppLayout({ children }) {
  return <AuthProvider>{children}</AuthProvider>;
}
