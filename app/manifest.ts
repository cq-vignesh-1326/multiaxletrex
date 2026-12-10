import type { MetadataRoute } from 'next'

/** Installable on a phone / tablet home screen: full screen, own icon (the logo). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PalaniMurugan Fleet Accounts',
    short_name: 'PalaniMurugan',
    description: 'Trip sheets, parties, drivers, truck papers and accounts',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f6f7fb',
    theme_color: '#f6f7fb',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
