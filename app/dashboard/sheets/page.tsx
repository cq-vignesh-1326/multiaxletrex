'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { calc } from '@/lib/convoy/calc'
import { isEmptySheet, isReady } from '@/lib/convoy/finish'
import { fmtD, inr, T } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { SheetSwitcher } from '@/components/convoy/SheetSwitcher'
import { useNewSheet } from '@/components/convoy/useNewSheet'
import { B, ConfirmButton, Head, MonthSelect, Plate, StatusPill, useMedia, useMonth } from '@/components/convoy/ui'

type StatusF = 'all' | 'open' | 'settled' | 'ready' | 'closed'
const PAGE = 60
const words = (s: Sheet) => [s.no, s.paperNo, s.vehicle, s.vehicle.replace(/\s/g, ''), s.driver, s.driver2, s.cleaner, ...s.loads.flatMap((l) => [l.from, l.to, l.goods, l.party])]
  .filter(Boolean).join(' ').toLowerCase()
const inStatus = (s: Sheet, f: StatusF) =>
  f === 'all' || (f === 'closed' ? !!s.closed : f === 'ready' ? isReady(s) : f === 'settled' ? s.settled && !s.closed : !s.settled && !s.closed)
/** "13–25 May" style dates */
const span = (a: string, b: string) => {
  if (!a && !b) return '—'
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const d = (x: string) => ({ d: +x.slice(8, 10), m: M[+x.slice(5, 7) - 1] })
  if (!a || !b) return fmtD(a || b)
  const x = d(a), y = d(b)
  return x.m === y.m ? `${x.d}–${y.d} ${y.m}` : `${x.d} ${x.m}–${y.d} ${y.m}`
}

export default function SheetsPage() {
  const { book, mutate, toast, vehicleF, setVehicleF, can } = useBook()
  const { inMonth } = useMonth()
  const router = useRouter()
  const newSheet = useNewSheet()
  const phone = useMedia('(max-width:760px)')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<StatusF>('all')
  const [shown, setShown] = useState(PAGE)
  // Overview links here with ?st=ready / ?st=open
  useEffect(() => {
    const v = new URLSearchParams(location.search).get('st')
    if (v === 'open' || v === 'settled' || v === 'ready' || v === 'closed') setSt(v)
  }, [])
  const regs = [...new Set(book.sheets.map((s) => s.vehicle).filter(Boolean))].sort()
  const real = book.sheets.filter((s) => !isEmptySheet(s))

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
  const base = real
    .filter((s) => inMonth(s) && (!vehicleF || s.vehicle === vehicleF))
    .filter((s) => { if (!terms.length) return true; const w = words(s); return terms.every((t) => w.includes(t)) })
  const count = (f: StatusF) => base.filter((s) => inStatus(s, f)).length
  const list = base.filter((s) => inStatus(s, st)).sort((a, b) => (b.from || '').localeCompare(a.from || '') || (b.created || 0) - (a.created || 0))
  const page = list.slice(0, shown)
  const open = (s: Sheet) => router.push(`/dashboard/sheets/${s.id}`)
  const chips: [StatusF, string, string][] = [['all', 'All', 'எல்லாம்'], ['open', 'Open', 'திறந்தது'], ['settled', 'Driver settled', 'டிரைவர் செட்டில்'], ['ready', 'Ready to close', 'மூட ரெடி'], ['closed', 'Closed', 'மூடியது']]
  const none = <div className="empty"><B en="No trip sheets match. Clear the search or pick All." ta="ஷீட் இல்லை. தேடலை அழிக்கவும் அல்லது எல்லாம் தேர்வு செய்யவும்." /></div>
  const openN = real.filter((s) => !s.closed).length

  return (
    <>
      <Head title={<B en="Trip sheets" ta="டிரிப் ஷீட்" />} sub={<B en={`${real.length} sheets · ${openN} open`} ta={`${real.length} ஷீட் · ${openN} திறந்தது`} />}>
        {can.edit && <button type="button" className="btn" onClick={newSheet}>+ <B en="New trip sheet" ta="புதிய ஷீட்" /></button>}
      </Head>

      <div className="filters">
        <SheetSwitcher />
        <label className="search grow">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE) }} placeholder={T('Search truck, driver, sheet no., paper no., place', 'வண்டி, டிரைவர், ஷீட் எண், ஊர் தேடு')} aria-label="Search trip sheets" />
        </label>
        <span className="fsel"><MonthSelect id="m2" /></span>
        <span className="fsel">
          <label className="note" htmlFor="v2"><B en="Truck" ta="வண்டி" /></label>
          <select id="v2" value={vehicleF} onChange={(e) => { setVehicleF(e.target.value); setShown(PAGE) }}>
            <option value="">{T('All trucks', 'எல்லா வண்டியும்')}</option>
            {regs.map((v) => <option key={v} value={v}>{v}</option>)}
            {vehicleF && !regs.includes(vehicleF) && <option value={vehicleF}>{vehicleF}</option>}
          </select>
        </span>
      </div>
      <div className="chips st-chips" role="group" aria-label="Status">
        {chips.map(([k, en, ta]) => (
          <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => { setSt(k); setShown(PAGE) }}>
            {en} <span className="ta">{ta}</span> <b>{count(k)}</b>
          </button>
        ))}
      </div>

      <section className="panel">
        {!list.length ? none : phone ? (
          <div className="cards-ph">
            {page.map((s) => {
              const r = calc(s)
              return (
                <button type="button" className="scard" key={s.id} onClick={() => open(s)}>
                  <span className="sc-t"><b className="mono c-blue">{s.no || '—'}</b>{s.vehicle && <Plate reg={s.vehicle} />}<b className={`num ${r.balance < 0 ? 'bad' : 'c-blue'}`}>{inr(r.balance)}</b></span>
                  <span className="note">{span(s.from, s.to)} · {[s.driver, s.driver2].filter(Boolean).join(', ') || '—'}</span>
                  <span className="sc-b">
                    <StatusPill s={s} r={r} />
                    <span className="note">{r.pending ? <span className="warn"><B en={'Rent due ' + inr(r.pending)} ta="வாடகை பாக்கி" /></span> : <span className="ok"><B en="Rent ✓" ta="வந்தாச்சு" /></span>}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="tblwrap">
            <table className="sheets-t">
              <thead><tr>
                <th>Sheet<span className="ta">ஷீட்</span></th><th>Truck<span className="ta">வண்டி</span></th><th>Status<span className="ta">நிலை</span></th>
                <th>Driver<span className="ta">டிரைவர்</span></th><th>Dates<span className="ta">தேதி</span></th>
                <th className="num">Rent<span className="ta">வாடகை</span></th><th className="num">Balance<span className="ta">மீதி</span></th>
                <th className="num">Rent due<span className="ta">வாடகை பாக்கி</span></th>
                {can.owner && <th />}
              </tr></thead>
              <tbody>
                {page.map((s) => {
                  const r = calc(s)
                  return (
                    <tr key={s.id} className="click" onClick={() => open(s)}>
                      <td><b className="mono c-blue">{s.no || '—'}</b></td>
                      <td>{s.vehicle ? <Plate reg={s.vehicle} /> : '—'}</td>
                      <td><StatusPill s={s} r={r} /></td>
                      <td>{s.driver || '—'}{s.driver2 && <span className="note"> · {s.driver2}</span>}</td>
                      <td>{span(s.from, s.to)}</td>
                      <td className="num">{inr(r.rent)}</td>
                      <td className={`num ${r.balance < 0 ? 'bad' : 'c-blue'}`} style={{ fontWeight: 600 }}>{inr(r.balance)}</td>
                      <td className="num">{r.pending ? <b className="warn">{inr(r.pending)}</b> : <span className="ok">✓</span>}</td>
                      {can.owner && (
                        <td>
                          {!s.closed && (
                            <ConfirmButton onConfirm={() => { mutate((b) => { b.sheets = b.sheets.filter((x) => x.id !== s.id) }); toast('Sheet deleted / ஷீட் நீக்கப்பட்டது') }}>
                              <B en="Delete" ta="நீக்கு" />
                            </ConfirmButton>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {list.length > shown && (
          <div className="secfoot center">
            <button type="button" className="ghost" onClick={() => setShown(shown + PAGE)}>
              <B en="Show 60 more" ta="இன்னும் 60 காட்டு" /> <span className="note">({shown} / {list.length})</span>
            </button>
          </div>
        )}
      </section>
    </>
  )
}
