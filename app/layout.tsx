import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

// Fonts are kept in app/fonts (Figtree, Poppins, IBM Plex Mono, Noto Sans Tamil) so the build never has to
// download them from Google Fonts (that download failed on Vercel).
const body = localFont({ src: './fonts/figtree-400-800.woff2', weight: '400 800', variable: '--font-body', display: 'swap' })
const display = localFont({
  src: [{ path: './fonts/poppins-500.woff2', weight: '500' }, { path: './fonts/poppins-600.woff2', weight: '600' }, { path: './fonts/poppins-700.woff2', weight: '700' }],
  variable: '--font-display', display: 'swap',
})
const mono = localFont({
  src: [{ path: './fonts/plexmono-400.woff2', weight: '400' }, { path: './fonts/plexmono-500.woff2', weight: '500' }, { path: './fonts/plexmono-600.woff2', weight: '600' }],
  variable: '--font-mono', display: 'swap',
})
const tamil = localFont({ src: './fonts/notosanstamil-400-500.woff2', weight: '400 500', variable: '--font-tamil', display: 'swap' })

export const metadata: Metadata = {
  title: 'PalaniMurugan Fleet Accounts',
  description: 'Trip sheets, driver accounts and reports for transport offices',
  applicationName: 'PalaniMurugan Fleet Accounts',
  appleWebApp: { capable: true, title: 'PalaniMurugan', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f6f7fb',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${mono.variable} ${tamil.variable}`} suppressHydrationWarning>
      <head>
        {/* Light unless this device chose Dark or Auto, and the text size this device chose; set before the first paint so the screen never flashes */}
        <script dangerouslySetInnerHTML={{ __html: "var d=document.documentElement;try{var t=localStorage.getItem('pm-theme'),z=localStorage.getItem('pm-text');d.dataset.theme=t==='dark'||t==='auto'?t:'light';d.dataset.text=z==='large'||z==='xl'?z:'normal'}catch(e){d.dataset.theme='light';d.dataset.text='normal'}" }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
