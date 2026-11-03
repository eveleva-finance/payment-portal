import type { NextRequest } from 'next/server';

// The public origin for links we hand out (invitation/reset links). Behind Render's
// proxy, req.url is the internal address (e.g. https://localhost:10000), so
// it can't be trusted for anything a browser will open. Render sets
// RENDER_EXTERNAL_URL on every web service; APP_URL overrides it.
export function appOrigin(req: NextRequest): string {
  const configured = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  if (configured) return configured.replace(/\/+$/, '');

  const forwardedHost = req.headers.get('x-forwarded-host');
  if (forwardedHost) {
    const proto = req.headers.get('x-forwarded-proto') ?? 'https';
    return `${proto}://${forwardedHost}`;
  }
  return new URL(req.url).origin;
}
