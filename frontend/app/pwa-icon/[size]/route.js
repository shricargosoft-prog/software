// PWA icons: /pwa-icon/192 and /pwa-icon/512
import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/lib/brand-icon';

export function generateStaticParams() {
  return [{ size: '192' }, { size: '512' }];
}

export async function GET(_request, { params }) {
  const size = (await params).size === '512' ? 512 : 192;
  return new ImageResponse(<BrandIcon size={size} />, { width: size, height: size });
}
