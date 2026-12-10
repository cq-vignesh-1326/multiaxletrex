import type { Metadata, Viewport } from 'next'
import { Figtree, IBM_Plex_Mono, Noto_Sans_Tamil, Poppins } from 'next/font/google'
import './globals.css'

const body = Figtree({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-body' })
const display = Poppins({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-display' })
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-mono' })
const tamil = Noto_Sans_Tamil({ subsets: ['tamil'], weight: ['400', '500'], variable: '--font-tamil' })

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
