/** @type {import('next').NextConfig} */
const appBuild = (process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || 'dev').trim();

const nextConfig = {
  env: {
    NEXT_PUBLIC_APP_BUILD: appBuild,
  },
  experimental: {
    typedRoutes: false,
    // Sin esto cada toque vuelve a pedir la pantalla al servidor, aunque acabes de verla.
    staleTimes: { dynamic: 30, static: 180 },
    serverComponentsExternalPackages: ['edge-tts-universal', 'mpg123-decoder', 'web-push'],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
      {
        source: '/app-build.txt',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
      {
        source: '/ops-embed.html',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
      {
        // Widget embebible en la web del salón (y más adelante Google Reserve).
        source: '/embed/:path*',
        headers: [{ key: 'Content-Security-Policy', value: 'frame-ancestors *' }],
      },
    ];
  },
};
export default nextConfig;
