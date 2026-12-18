'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { sampleBook } from '@/lib/convoy/migrate'
import { emptyBook, useBook } from './BookProvider'
import { QuickFab } from './QuickEntry'
import { Search } from './Search'
import { B, Brand } from './ui'

/** Accounts stays last in the list (the owner placed it there); Settings sits at the bottom. */
export const NAV: { href: string; en: string; ta: string; phone?: string }[] = [
  { href: '/dashboard', en: 'Overview', ta: 'மொத்த கணக்கு', phone: 'Overview' },
  { href: '/dashboard/sheets', en: 'Trip sheets', ta: 'டிரிப் ஷீட்', phone: 'Trips' },
  { href: '/dashboard/parties', en: 'Parties', ta: 'பார்ட்டி கணக்கு', phone: 'Parties' },
  { href: '/dashboard/masters', en: 'Drivers & vehicles', ta: 'டிரைவர் & வண்டி' },
  { href: '/dashboard/fleet', en: 'Fleet care', ta: 'வண்டி மெயின்டனன்ஸ்' },
  { href: '/dashboard/reports', en: 'Reports', ta: 'ரிப்போர்ட்' },
  { href: '/dashboard/accounts', en: 'Accounts', ta: 'வரவு செலவு' },
]
export const ROLE_NAME: Record<string, [string, string]> = { owner: ['Owner', 'ஓனர்'], staff: ['Office', 'ஆபிஸ்'], viewer: ['View only', 'பார்க்க மட்டும்'] }

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const { book, can } = useBook()
  const active = (href: string) => (href === '/dashboard' ? path === href : path.startsWith(href))
  const openId = path.match(/^\/dashboard\/sheets\/([^/]+)/)?.[1] || null
  // Quick add: Trip sheets and an open (not closed) sheet only
  const showFab = can.edit && path.startsWith('/dashboard/sheets') && !(openId && book.sheets.find((s) => s.id === openId)?.closed)
  const nav = useRef<HTMLElement>(null)
  const more = ['/dashboard/masters', '/dashboard/fleet', '/dashboard/reports', '/dashboard/accounts', '/dashboard/settings', '/dashboard/more'].some((h) => path.startsWith(h))

  // phone tab bar height, so the totals bar, + button and page padding sit above it
  useEffect(() => {
    const el = nav.current!
    const put = () => document.documentElement.style.setProperty('--tabbar-h', getComputedStyle(el).position === 'fixed' ? el.offsetHeight + 'px' : '0px')
    let f = 0
    const later = () => { cancelAnimationFrame(f); f = requestAnimationFrame(put) }
    const ro = new ResizeObserver(later)
    ro.observe(el)
    window.addEventListener('resize', later)
    later()
    return () => { cancelAnimationFrame(f); ro.disconnect(); window.removeEventListener('resize', later) }
  }, [])

  return (
    <div className="app">
      <div className="topbar">
        <Brand />
        <button type="button" className="tb-search" onClick={() => window.dispatchEvent(new Event('pm-search'))} aria-label="Search / தேடு">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </button>
      </div>
      <nav className="rail" aria-label="Menu" ref={nav}>
        <Brand />
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={`navbtn${n.phone ? ' ph' : ''}`} aria-current={active(n.href) ? 'true' : undefined}>
            <span className="pc">{n.en}</span>{n.phone && <span className="phn">{n.phone}</span>}<span className="ta">{n.ta}</span>
          </Link>
        ))}
        <Link href="/dashboard/more" className="navbtn more ph" aria-current={more ? 'true' : undefined}>
          <span className="phn">More</span><span className="ta">மேலும்</span>
        </Link>
        <div className="foot">
          <Link href="/dashboard/settings" className="navbtn" aria-current={active('/dashboard/settings') ? 'true' : undefined}>Settings<span className="ta">செட்டிங்ஸ்</span></Link>
          <SyncStatus />
        </div>
      </nav>
      <main id="main">
        <Banner />
        {children}
      </main>
      {showFab && <QuickFab key={openId || 'list'} openId={openId} onSheet={!!openId} />}
      <Search />
    </div>
  )
}

/** Saving status with who is logged in: "Saved online · Ravi (Office)". */
export function SyncStatus() {
  const { mode, saving, err, offline, session } = useBook()
  const who = <span className="who">{session.user.full_name} ({ROLE_NAME[session.user.role]?.[0] || session.user.role})</span>
  let st: React.ReactNode
  if (offline) st = <><i className="dot warn" /><B en="Offline — will send when online" ta="இன்டர்நெட் இல்லை — வந்ததும் அனுப்பும்" /></>
  else if (mode === 'error' || err) st = <><i className="dot bad" /><B en="Not saved online" ta="ஆன்லைனில் சேவ் ஆகவில்லை" /></>
  else if (mode === 'pending') st = <><i className="dot" /><B en="Book not started" ta="ஆன்லைன் கணக்கு இன்னும் தொடங்கவில்லை" /></>
  else if (saving) st = <><i className="dot info" /><B en="Sending…" ta="சேவ் ஆகிறது…" /></>
  else st = <><i className="dot ok" /><B en="Saved online" ta="சேவ் ஆனது" /></>
  return <div className="sync" role="status">{st}<span> · </span>{who}</div>
}

function Banner() {
  const { mode, err, replaceAll, toast, can } = useBook()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  if (mode === 'error' || (err && err !== 'offline')) {
    return (
      <div className="panel" style={{ padding: '12px 16px', borderColor: 'var(--bad)' }}>
        <b><B en="Changes are not being saved" ta="நீங்கள் மாற்றுவது சேவ் ஆகவில்லை" /></b>{' '}
        <span className="note"><B en="Check your internet and reload the page. Keep this tab open until it says Saved online." ta="இன்டர்நெட் செக் செய்து பக்கத்தை மீண்டும் ஏற்றவும்." /></span>
      </div>
    )
  }
  if (mode !== 'pending' || !can.owner) return null
  const start = async (sample: boolean) => {
    setBusy(true)
    await replaceAll(sample ? sampleBook() : emptyBook())
    toast(sample ? 'Sample sheets loaded / மாதிரி ஷீட் ஏற்றப்பட்டது' : 'Book started / தொடங்கப்பட்டது')
  }
  return (
    <div className="panel banner">
      <div style={{ minWidth: 0, maxWidth: '62ch' }}>
        <b><B en="Start your book" ta="கணக்கை தொடங்கவும்" /></b>
        <div className="note">
          <B en="Restore the backup from the current app, load the five sample paper sheets, or start with an empty book." ta="பழைய பேக்கப்பை ரீஸ்டோர் செய்யவும், அல்லது காலியாக தொடங்கவும்." />
        </div>
      </div>
      <div className="actions">
        <button type="button" className="btn" disabled={busy} onClick={() => router.push('/dashboard/settings#backup')}><B en="Restore a backup" ta="பேக்கப் ரீஸ்டோர்" /></button>
        <button type="button" className="ghost" disabled={busy} onClick={() => start(true)}><B en="Load sample sheets" ta="மாதிரி ஷீட்" /></button>
        <button type="button" className="ghost" disabled={busy} onClick={() => start(false)}><B en="Start empty" ta="காலியாக தொடங்கு" /></button>
      </div>
    </div>
  )
}
