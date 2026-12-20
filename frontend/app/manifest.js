import { COMPANY } from '@/lib/company';

// Makes the app installable on PC / Mac / phone ("Install app" in the browser)
export default function manifest() {
  return {
    name: COMPANY.name,
    short_name: COMPANY.shortName,
    description: `${COMPANY.name} – track your parcel, booking and billing`,
    id: '/dashboard', // do not change: phones know the installed app by it
    start_url: '/start',
    scope: '/',
    display: 'standalone',
    background_color: '#121213',
    theme_color: '#12233f',
    lang: 'en',
    categories: ['business', 'shopping'],
    shortcuts: [
      { name: 'Track shipment', url: '/#track', icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }] },
      { name: 'Login', url: '/login', icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }] },
    ],
    // shown in the install window of Android and Chrome
    screenshots: [
      { src: '/pwa/phone-1.jpg', sizes: '780x1688', type: 'image/jpeg', form_factor: 'narrow', label: 'Track your parcel' },
      { src: '/pwa/phone-2.jpg', sizes: '780x1688', type: 'image/jpeg', form_factor: 'narrow', label: 'Our services' },
      { src: '/pwa/phone-3.jpg', sizes: '780x1688', type: 'image/jpeg', form_factor: 'narrow', label: 'Login for clients and branches' },
      { src: '/pwa/wide-1.jpg', sizes: '1440x900', type: 'image/jpeg', form_factor: 'wide', label: 'Track your parcel' },
    ],
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
