// Every request to /api/* is forwarded to the Express backend.
// On the VPS set BACKEND_URL if the backend runs on another host/port.
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:4000';

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root: import.meta.dirname },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${BACKEND_URL}/api/:path*` }];
  },
  // the scroll-story frames never change under the same URL (RoadStory.js adds ?v=N): cache them for a year
  async headers() {
    return [{ source: '/road/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }];
  },
};

export default nextConfig;
