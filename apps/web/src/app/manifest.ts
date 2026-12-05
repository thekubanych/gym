import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

async function clubName(): Promise<string> {
  try {
    const res = await fetch(`${API_URL}/api/v1/auth/club`, { cache: 'no-store' });
    if (res.ok) return ((await res.json()) as { name: string }).name;
  } catch {
    // the API is not reachable: keep the default name
  }
  return 'Клуб';
}

/** Installable portal: its own window, starting on "Today". */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const name = await clubName();
  return {
    id: '/',
    name,
    short_name: name,
    start_url: '/today',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0e0f11',
    theme_color: '#0e0f11',
    lang: 'ky',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
