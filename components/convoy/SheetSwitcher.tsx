'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { calc } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fmtD, inr } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from './BookProvider'
import { B, Plate, StatusPill, useMedia } from './ui'
import { useNewSheet } from './useNewSheet'

const newest = (a: Sheet, b: Sheet) => (b.from || b.to || '').localeCompare(a.from || a.to || '') || (b.created || 0) - (a.created || 0)

/** Dropdown of sheet numbers (ongoing, then closed) with an info card for the one under the pointer. */
export function SheetSwitcher({ currentId }: { currentId?: string }) {
  const { book, can } = useBook()
  const router = useRouter()
  const newSheet = useNewSheet()
  const phone = useMedia('(max-width:760px)')
  const [open, setOpen] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const cur = book.sheets.find((x) => x.id === currentId)

  const list = book.sheets.filter((x) => x.id === currentId || !isEmptySheet(x)).sort(newest)
  const going = list.filter((x) => !x.closed)
  const closed = list.filter((x) => x.closed)
  const flat = [...going, ...closed]

  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    setHover(currentId || flat[0]?.id || null)
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('.sw-list [aria-selected="true"], .sw-list button')?.focus())
    return () => document.removeEventListener('pointerdown', out)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const go = (id: string) => { setOpen(false); if (id !== currentId) router.push(`/dashboard/sheets/${id}`) }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLElement>('.sw-btn')?.focus(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const btns = [...box.current!.querySelectorAll<HTMLElement>('.sw-list button')]
    const i = btns.indexOf(document.activeElement as HTMLElement)
    const n = btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    n?.focus()
    if (n?.dataset.id) setHover(n.dataset.id)
  }
  const name = (x: Sheet) => x.no || (x.vehicle ? x.vehicle : x.id === currentId ? 'New sheet / புதிய ஷீட்' : 'No vehicle yet / வண்டி இல்லை')
  const item = (x: Sheet) => (
    <button key={x.id} type="button" role="option" data-id={x.id} aria-selected={x.id === currentId} className={x.id === currentId ? 'on' : ''}
      onMouseEnter={() => setHover(x.id)} onFocus={() => setHover(x.id)} onClick={() => go(x.id)}>
      <span>{name(x)}</span>{x.id === currentId && <span aria-hidden="true">✓</span>}
    </button>
  )
  const h = !phone && hover ? book.sheets.find((x) => x.id === hover) : undefined
  const hr = h && calc(h)

  return (
    <div className="sw" ref={box} onKeyDown={onKey}>
      <button type="button" className={`sw-btn${currentId ? '' : ' main'}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {cur ? <><span className="ta-l"><B en="Sheet" ta="ஷீட்" /></span> <b>{cur.no || '—'}</b></> : <B en="Open sheet" ta="ஷீட் திற" />}
        <span aria-hidden="true" className="caret">▾</span>
      </button>
      {open && (
        <div className="sw-pop">
          <div className="sw-list" role="listbox" aria-label="Trip sheets">
            {can.edit && <button type="button" className="sw-new" onClick={() => { setOpen(false); newSheet() }}>+ <B en="New trip sheet" ta="புதிய ஷீட்" /></button>}
            <div className="sw-g"><B en={`Ongoing (${going.length})`} ta="நடப்பவை" /></div>
            {going.map(item)}
            {closed.length > 0 && <div className="sw-g"><B en={`Closed (${closed.length})`} ta="மூடியது" /></div>}
            {closed.map(item)}
          </div>
          {h && hr && (
            <div className="sw-card" aria-live="polite">
              <div className="sw-ct"><b>{h.no || '—'}</b>{h.vehicle ? <Plate reg={h.vehicle} /> : <span className="note"><B en="No vehicle yet" ta="வண்டி இல்லை" /></span>}</div>
              <StatusPill s={h} r={hr} />
              <dl>
                <div><dt><B en={h.driver2 ? 'Drivers' : 'Driver'} ta="டிரைவர்" /></dt><dd className="names">{[h.driver, h.driver2].filter(Boolean).map((n) => <span key={n}>{n}</span>)}{!h.driver && !h.driver2 && '—'}</dd></div>
                <div><dt><B en="Dates" ta="தேதி" /></dt><dd>{fmtD(h.from)} – {fmtD(h.to)}</dd></div>
                <div><dt><B en="Rent" ta="வாடகை" /></dt><dd className="c-green">{inr(hr.rent)}</dd></div>
                <div><dt><B en="Expense" ta="செலவு" /></dt><dd className="c-red">{inr(hr.expense)}</dd></div>
                <div><dt><B en="Balance" ta="மீதி" /></dt><dd className="c-blue">{inr(hr.balance)}</dd></div>
                <div><dt><B en="Rent due" ta="வாடகை பாக்கி" /></dt><dd>{hr.pending ? <span className="warn">{inr(hr.pending)}</span> : <span className="ok">✓</span>}</dd></div>
                {h.closed && <div><dt><B en="Closed" ta="மூடியது" /></dt><dd>{fmtD(h.closedAt || '')}</dd></div>}
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
