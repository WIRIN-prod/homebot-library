/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  compress: true,
  serverExternalPackages: ['highlight.js'],
  // pages only: /api/asset and /api/raw set their own sandbox policy
  async headers() {
    return [{ source: '/', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'; frame-src 'self' blob:" }] }];
  },
};

export default nextConfig;
