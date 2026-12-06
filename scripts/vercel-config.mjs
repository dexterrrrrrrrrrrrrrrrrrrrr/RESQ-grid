import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export function vercelConfig(backend) {
  const url = new URL(backend);
  if (
    url.protocol !== 'https:' ||
    !url.hostname.endsWith('.onrender.com') ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error(
      'Supply only the Render API HTTPS origin, without a path or credentials.',
    );
  const origin = url.origin;
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    installCommand: 'npm ci',
    buildCommand:
      'node scripts/report-assets.mjs && npm run build -w @resq/shared && npm run build -w @resq/web && node scripts/build-sw.mjs',
    outputDirectory: 'apps/web/dist',
    rewrites: [
      { source: '/api/auth/:path*', destination: `${origin}/api/auth/:path*` },
      // Vercel rejects the trailing-slash source; Engine.IO requires it upstream.
      { source: '/api/socket.io', destination: `${origin}/socket.io/` },
      { source: '/api/:path*', destination: `${origin}/:path*` },
      { source: '/((?!api(?:/|$)).*)', destination: '/index.html' },
    ],
    headers: [
      {
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
    ],
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = vercelConfig(process.argv[2]);
  writeFileSync('vercel.json', JSON.stringify(config, null, 2) + '\n');
  console.log(
    'Generated vercel.json with the Render API origin. No secrets included.',
  );
}
