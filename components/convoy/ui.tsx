'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { calc, monthOf, type SheetCalc } from '@/lib/convoy/calc'
import { statusOf } from '@/lib/convoy/finish'
import { inr, monLbl, T, uid } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from './BookProvider'

/** English label with its Tamil line. */
export function B({ en, ta }: { en: React.ReactNode; ta: string }) {
  return <>{en} <span className="ta">{ta}</span></>
}

/** Logo and app name: side menu, phone top bar and login. */
export const Brand = () => (
  <div className="brand">
    <Image src="/logo.jpg" alt="Lord Murugan" width={176} height={222} unoptimized priority />
    <div>PalaniMurugan<small>FLEET ACCOUNTS</small></div>
  </div>
)

export function Head({ title, sub, children }: { title: React.ReactNode; sub: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="top">
      <div><h1>{title}</h1><div className="sub">{sub}</div></div>
      <div className="actions">{children}</div>
    </header>
  )
}

/** Sheet status: orange until the driver is settled, green when settled, dark green when closed.
 *  two: amount line in bold with the Tamil under it in small text (narrow table column). */
export function StatusPill({ s, r = calc(s), short, two }: { s: Sheet; r?: SheetCalc; short?: boolean; two?: boolean }) {
  const k = statusOf(s, r)
  const [cls, en, ta]: [string, string, string] =
    k === 'closed' ? ['closed', '✓ Closed', 'க்ளோஸ் ஆச்சு']
      : k === 'settled' ? ['settled', '✓ Driver settled', 'டிரைவர் செட்டில்']
        : k === 'pay' ? ['warn', 'Pay driver ' + inr(r.settle), 'டிரைவருக்கு கொடு']
          : k === 'returns' ? ['warn', (short ? 'Returns ' : 'Driver returns ') + inr(-r.settle), 'டிரைவர் திருப்பி தரணும்']
            : ['warn', 'Not settled', 'செட்டில் ஆகவில்லை']
  if (two) return <span className={`pill two ${cls}`}><b>{en}</b><small className="ta">{ta}</small></span>
  return <span className={`pill ${cls}`}><B en={en} ta={ta} /></span>
}

/** D1 name, then D2 name on the next line (only when there is a driver 2). */
export const DriverLines = ({ s }: { s: Pick<Sheet, 'driver' | 'driver2'> }) =>
  s.driver || s.driver2 ? (
    <span className="dl">
      {s.driver && <span><i>D1</i> {s.driver}</span>}
      {s.driver2 && <span><i>D2</i> {s.driver2}</span>}
    </span>
  ) : <>—</>

/** True while the media query matches (false on the server). */
export function useMedia(q: string) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
    () => window.matchMedia(q).matches,
    () => false,
  )
}

// ---------- theme: light by default on every device; the choice is kept per device ----------
type Theme = 'light' | 'dark' | 'auto'
export function ThemeSwitch() {
  const [t, setT] = useState<Theme>('light')
  useEffect(() => { const d = document.documentElement.dataset.theme; if (d === 'dark' || d === 'auto') setT(d) }, [])
  const pick = (v: Theme) => {
    setT(v)
    document.documentElement.dataset.theme = v
    try { localStorage.setItem('pm-theme', v) } catch { /* private mode */ }
  }
  const opts: [Theme, string, string][] = [['light', 'Light', 'லைட்'], ['dark', 'Dark', 'டார்க்'], ['auto', 'Auto', 'போன் படி']]
  return (
    <div className="theme" role="group" aria-label="Theme / ஸ்கிரீன் கலர்">
      {opts.map(([v, en, ta]) => (
        <button key={v} type="button" className={t === v ? 'on' : ''} aria-pressed={t === v} onClick={() => pick(v)}>{en}<span className="ta">{ta}</span></button>
      ))}
    </div>
  )
}

// ---------- text size: Normal / Large / Extra large (27-inch), kept per device ----------
type TextSize = 'normal' | 'large' | 'xl'
export function TextSizeSwitch() {
  const [t, setT] = useState<TextSize>('normal')
  useEffect(() => { const d = document.documentElement.dataset.text; if (d === 'large' || d === 'xl') setT(d) }, [])
  const pick = (v: TextSize) => {
    setT(v)
    document.documentElement.dataset.text = v
    try { localStorage.setItem('pm-text', v) } catch { /* private mode */ }
  }
  const opts: [TextSize, string, string][] = [['normal', 'Normal', 'சாதாரணம்'], ['large', 'Large', 'பெரிது'], ['xl', 'Extra large · 27″', 'மிகப் பெரிது']]
  return (
    <div className="theme" role="group" aria-label="Text size / எழுத்து அளவு">
      {opts.map(([v, en, ta]) => (
        <button key={v} type="button" className={t === v ? 'on' : ''} aria-pressed={t === v} onClick={() => pick(v)}>{en}<span className="ta">{ta}</span></button>
      ))}
    </div>
  )
}

/**
 * Small card that explains a number. Laptop: shows while the mouse rests on it. Phone / tablet:
 * tap to show, tap again or elsewhere to hide. Esc and scrolling hide it; keyboard focus shows it.
 */
export function Pop({ trigger, children, label, className = '' }: { trigger: React.ReactNode; children: React.ReactNode; label: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: -9999, top: 0, width: 320 })
  const t = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const fine = useMedia('(hover:hover) and (pointer:fine)')
  const place = useCallback(() => {
    const b = t.current?.getBoundingClientRect()
    if (!b) return
    const width = Math.min(320, window.innerWidth - 16)
    const h = card.current?.offsetHeight || 220
    const left = Math.min(Math.max(8, b.left + b.width / 2 - width / 2), window.innerWidth - width - 8)
    let top = b.bottom + 6
    if (top + h > window.innerHeight - 8) top = Math.max(8, b.top - h - 6)
    setPos({ left, top, width })
  }, [])
  useLayoutEffect(() => { if (open) place() }, [open, place])
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const down = (e: PointerEvent) => { const n = e.target as Node; if (!t.current?.contains(n) && !card.current?.contains(n)) close() }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', down)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', down)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
  // leaving the sheet hides it
  useEffect(() => () => setOpen(false), [])
  return (
    <>
      <span
        ref={t}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={label}
        className={`pop-t ${className}`}
        onMouseEnter={fine ? () => setOpen(true) : undefined}
        onMouseLeave={fine ? () => setOpen(false) : undefined}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setOpen(true) }}
        onBlur={fine ? () => setOpen(false) : undefined}
        onClick={fine ? undefined : (e) => { e.stopPropagation(); setOpen((o) => !o) }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen((o) => !o) } }}
      >{trigger}</span>
      {open && createPortal(<div ref={card} className="pop" role="tooltip" style={pos}>{children}</div>, document.body)}
    </>
  )
}

// ---------- bill / paper photos ----------
/** Shrink a photo on the device to about 200 KB (JPEG). */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  let max = 1600
  let q = 0.78
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const url = c.toDataURL('image/jpeg', q)
    if (url.length * 0.75 <= 210_000 || i === 5) return url
    max = Math.round(max * 0.82)
    q = Math.max(0.5, q - 0.06)
  }
  throw new Error('unreachable')
}

/** "+ Photo" / "✓ Photo" button; opens the photos with Add and Remove. */
export function Photos({ ids = [], onChange, readOnly, label = 'Bill photo' }: { ids?: string[]; onChange: (ids: string[]) => void; readOnly?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const add = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setErr('')
    try {
      const data = await shrink(f)
      const id = uid() + uid()
      const res = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, data }) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'failed')
      onChange([...ids, id])
      setOpen(true)
    } catch (e) {
      console.error('Photo upload failed', e)
      setErr(T('Photo not saved — check internet and try again', 'போட்டோ சேவ் ஆகவில்லை'))
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }
  const picker = <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files?.[0])} />
  if (!ids.length && readOnly) return null
  return (
    <>
      {ids.length ? (
        <span role="button" tabIndex={0} className="ph-chip" onClick={() => setOpen(true)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(true) }} aria-label={label}>
          ✓ <B en={ids.length > 1 ? `Photos ${ids.length}` : 'Photo'} ta="போட்டோ" />
        </span>
      ) : (
        <span role="button" tabIndex={0} className="ph-add" aria-label={label} onClick={() => !busy && file.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter') file.current?.click() }}>
          {busy ? '…' : <>+ <B en="Photo" ta="போட்டோ" /></>}
        </span>
      )}
      {picker}
      {err && <span className="err">{err}</span>}
      {open && (
        <Modal label={label} onClose={() => setOpen(false)}>
          <h3><B en={label} ta="போட்டோ" /></h3>
          <div className="ph-grid">
            {ids.map((id) => (
              <figure key={id}>
                <a href={`/api/photos/${id}`} target="_blank" rel="noopener"><img src={`/api/photos/${id}`} alt={label} loading="lazy" /></a>
                {!readOnly && <button type="button" className="link danger" onClick={() => onChange(ids.filter((x) => x !== id))}><B en="Remove" ta="டெலீட்" /></button>}
              </figure>
            ))}
          </div>
          {err && <div className="err">{err}</div>}
          <div className="m-acts">
            {!readOnly && <button type="button" className="ghost" disabled={busy} onClick={() => file.current?.click()}>{busy ? '…' : <B en="+ Add photo" ta="போட்டோ சேர்" />}</button>}
            <button type="button" className="btn" onClick={() => setOpen(false)}><B en="Done" ta="சரி" /></button>
          </div>
        </Modal>
      )}
    </>
  )
}

/** Small solid chip: orange / green / dark green / red / blue. */
export const Chip = ({ k, children }: { k: 'warn' | 'ok' | 'closed' | 'bad' | 'info' | 'mute'; children: React.ReactNode }) =>
  <span className={`pill ${k === 'ok' ? 'settled' : k}`}>{children}</span>

/** Small centred message box. */
export function Modal({ onClose, children, label, wide }: { onClose: () => void; children: React.ReactNode; label: string; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  )
}
// ---------- section look: coloured badge with a white line icon ----------
const ICONS = {
  clipboard: <><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4h6v3H9zM9 12h6M9 16h4" /></>,
  truck: <><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7" /><circle cx="6" cy="17.5" r="1.8" /><circle cx="16.5" cy="17.5" r="1.8" /></>,
  rupee: <path d="M7 5h10M7 9.5h10M7 5h3.5a4.5 4.5 0 0 1 0 9H7l8 6" />,
  fuel: <><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M6 8h6" /><path d="M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5" /></>,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 11.5h.01M12 11.5h.01M16 11.5h.01M8 15.5h.01M12 15.5h.01M16 15.5v2.5" /></>,
  warn: <path d="M12 3 2 20h20zM12 10v4.5M12 17.5h.01" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
}
export type IconName = keyof typeof ICONS
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
)

/** Section title: bilingual title + optional total (no coloured badge before it). */
export function SecHead({ icon, en, ta, meta, metaId }: { icon: IconName; en: React.ReactNode; ta: string; meta?: React.ReactNode; metaId?: string }) {
  return (
    <h2 data-icon={icon}>
      <span><B en={en} ta={ta} /></span>
      {meta != null && <span className="meta" id={metaId}>{meta}</span>}
    </h2>
  )
}

/** Vehicle number drawn as a yellow commercial number plate. */
export const Plate = ({ reg }: { reg: string }) => <span className="plate">{reg}</span>


// ---------- month filter shared by overview, sheets and reports ----------
export function useMonth() {
  const { book, monthF, setMonthF } = useBook()
  const months = [...new Set(book.sheets.map(monthOf))].sort().reverse()
  const inMonth = (s: Sheet) => monthF === 'All' || monthOf(s) === monthF
  const monthName = monthF === 'All' ? T('all months', 'எல்லா மாதமும்') : monLbl(monthF)
  return { months, monthF, setMonthF, inMonth, monthName }
}

export function MonthSelect({ id }: { id: string }) {
  const { months, monthF, setMonthF } = useMonth()
  return (
    <>
      <label className="note" htmlFor={id}><B en="Month" ta="மாதம்" /></label>
      <select id={id} value={monthF} onChange={(e) => setMonthF(e.target.value)}>
        <option value="All">{T('All months', 'எல்லா மாதமும்')}</option>
        {months.map((m) => <option key={m} value={m}>{monLbl(m)}</option>)}
      </select>
    </>
  )
}

/** Destructive button that needs a second tap within 3.5 s. */
export function ConfirmButton({ onConfirm, children, className = 'ghost danger' }: { onConfirm: () => void; children: React.ReactNode; className?: string }) {
  const [armed, setArmed] = useState(false)
  const t = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(t.current), [])
  return (
    <button
      type="button"
      className={className + (armed ? ' armed' : '')}
      onClick={(e) => {
        e.stopPropagation()
        if (!armed) {
          setArmed(true)
          t.current = setTimeout(() => setArmed(false), 3500)
          return
        }
        clearTimeout(t.current)
        setArmed(false)
        onConfirm()
      }}
    >
      {armed ? <B en="Tap again to confirm" ta="மீண்டும் தட்டவும்" /> : children}
    </button>
  )
}

/** Right-hand slide-over panel. */
export function Drawer({ onClose, children, up }: { onClose: () => void; children: React.ReactNode; up?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className={up ? 'drawer up' : 'drawer'} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      {children}
    </div>
  )
}

export const CancelBtn = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="ghost" onClick={onClick}><B en="Cancel" ta="கேன்சல்" /></button>
)

export const CloseX = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="closex" onClick={onClick} aria-label="Close / க்ளோஸ்">×</button>
)
