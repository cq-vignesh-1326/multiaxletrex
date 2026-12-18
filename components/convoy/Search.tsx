'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { calc } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fmtD, inr } from '@/lib/convoy/format'
import { parties } from '@/lib/convoy/parties'
import { useBook } from './BookProvider'
import { B, Modal, StatusPill } from './ui'

type Hit = { k: string; group: string; title: React.ReactNode; sub: React.ReactNode; go: () => void }

/** Global search (Ctrl K, or the search box): a sheet, truck, party or driver as you type. */
export function Search() {
  const { book, version, setVehicleF } = useBook()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true) }
    }
    const ev = () => setOpen(true)
    document.addEventListener('keydown', key)
    window.addEventListener('pm-search', ev)
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('pm-search', ev) }
  }, [])

  const hits = useMemo<Hit[]>(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!terms.length) return []
    const has = (w: string) => terms.every((t) => w.toLowerCase().includes(t))
    const go = (href: string) => () => { setOpen(false); router.push(href) }
    const out: Hit[] = []
    book.sheets
      .filter((s) => !isEmptySheet(s) && has([s.no, s.paperNo, s.vehicle, s.vehicle.replace(/\s/g, ''), s.driver, s.driver2, ...s.loads.flatMap((l) => [l.from, l.to, l.party])].filter(Boolean).join(' ')))
      .sort((a, b) => (b.from || '').localeCompare(a.from || ''))
      .slice(0, 8)
      .forEach((s) => out.push({
        k: 's' + s.id, group: 'Trip sheets', go: go(`/dashboard/sheets/${s.id}`),
        title: <><b className="mono">{s.no || '—'}</b> <span className="plate">{s.vehicle || '—'}</span> <StatusPill s={s} /></>,
        sub: <>{fmtD(s.from)} – {fmtD(s.to)} · {s.driver || '—'} · {inr(calc(s).balance)}</>,
      }))
    book.vehicles.filter((v) => has(v.reg + ' ' + v.reg.replace(/\s/g, '') + ' ' + v.model)).slice(0, 5).forEach((v) => out.push({
      k: 'v' + v.id, group: 'Trucks', title: <span className="plate">{v.reg}</span>, sub: <>{book.sheets.filter((s) => s.vehicle === v.reg).length} <B en="sheets" ta="ஷீட்" /></>,
      go: () => { setVehicleF(v.reg); setOpen(false); router.push('/dashboard/sheets') },
    }))
    parties(book).filter((p) => has(p.name + ' ' + (p.rec?.place || ''))).slice(0, 5).forEach((p) => out.push({
      k: 'p' + p.key, group: 'Parties', title: <b>{p.name}</b>, go: go(`/dashboard/parties/${encodeURIComponent(p.key)}`),
      sub: <>{p.loads.length} <B en="loads" ta="லோடு" />{p.due ? <> · <span className="warn">{inr(p.due)} <B en="pending" ta="பெண்டிங்" /></span></> : null}</>,
    }))
    book.people.filter((p) => has(p.name + ' ' + p.phone)).slice(0, 5).forEach((p) => out.push({
      k: 'd' + p.id, group: p.role === 'cleaner' ? 'Cleaners' : 'Drivers', title: <b>{p.name}</b>, sub: p.phone || '—',
      go: go(`/dashboard/masters?driver=${encodeURIComponent(p.name)}`),
    }))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, version, book])

  useEffect(() => { setAt(0) }, [q])
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }, [at])
  if (!open) return null
  const close = () => { setOpen(false); setQ('') }
  const groups = [...new Set(hits.map((h) => h.group))]
  const TA: Record<string, string> = { 'Trip sheets': 'டிரிப் ஷீட்', Trucks: 'வண்டி', Parties: 'பார்ட்டி', Drivers: 'டிரைவர்', Cleaners: 'கிளீனர்' }
  return (
    <Modal label="Search" onClose={close} wide>
      <label className="search big">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sheet, truck, party, driver"
          placeholder="Search sheet, truck, party, driver… / தேடு"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, hits.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)) }
            if (e.key === 'Enter' && hits[at]) { hits[at].go(); setQ('') }
          }}
        />
      </label>
      <div className="s-res" ref={list}>
        {!q.trim() ? <div className="note"><B en="Type a sheet no., truck number, party or driver name. Ctrl K opens this from any page." ta="ஷீட் எண், வண்டி எண், பார்ட்டி, டிரைவர் பெயர் டைப் செய்யவும்" /></div>
          : !hits.length ? <div className="note"><B en="Nothing found" ta="எதுவும் இல்லை" /></div>
            : groups.map((g) => (
              <div key={g}>
                <div className="sw-g">{g} <span className="ta">{TA[g]}</span></div>
                {hits.filter((h) => h.group === g).map((h) => {
                  const i = hits.indexOf(h)
                  return (
                    <button type="button" key={h.k} className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => { h.go(); setQ('') }}>
                      <span className="s-t">{h.title}</span><span className="note">{h.sub}</span>
                    </button>
                  )
                })}
              </div>
            ))}
      </div>
    </Modal>
  )
}
