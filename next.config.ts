import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Quote uploads go through a server action (15 MB file limit, plus form overhead).
  experimental: { serverActions: { bodySizeLimit: '16mb' } },
  serverExternalPackages: ['@node-rs/argon2', '@react-pdf/renderer'],
  outputFileTracingIncludes: { '/api/deals/[id]/proposal-pdf': ['./assets/fonts/**', './public/brand/**'] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
