import { COMPANY } from '@/lib/company';
import AppMode from '@/components/AppMode';
import { INSTALL_SCRIPT } from '@/lib/install-script';
import TabSessionListener from '@/components/TabSessionListener';
import './globals.css';

export const metadata = {
  title: { default: COMPANY.name, template: `%s | ${COMPANY.name}` },
  description: `${COMPANY.name} – ${COMPANY.tagline}. Track your shipment online.`,
  applicationName: COMPANY.name,
  appleWebApp: { capable: true, title: COMPANY.shortName, statusBarStyle: 'default' },
};

export const viewport = {
  themeColor: '#12233f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
        <TabSessionListener />
        <AppMode />
        {children}
      </body>
    </html>
  );
}
