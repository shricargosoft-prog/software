import { COMPANY } from '@/lib/company';

// Makes the app installable on PC / Mac / phone ("Install app" in the browser)
export default function manifest() {
  return {
    name: COMPANY.name,
    short_name: COMPANY.shortName,
    description: `${COMPANY.name} – booking, tracking and billing`,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f5f7',
    theme_color: '#12233f',
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
