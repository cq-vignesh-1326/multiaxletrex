'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { calc } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fmtD, inr, nf, T } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { SheetSwitcher } from '@/components/convoy/SheetSwitcher'
import { useNewSheet } from '@/components/convoy/useNewSheet'
import { B, ConfirmButton, Head, MonthSelect, StatusPill, useMedia, useMonth } from '@/components/convoy/ui'

type StatusF = 'all' | 'open' | 'settled' | 'closed'
const PAGE = 60
const words = (s: Sheet) => [s.no, s.paperNo, s.vehicle, s.driver, s.driver2, s.cleaner, ...s.loads.flatMap((l) => [l.from, l.to, l.goods, (l as { party?: string }).party])]
  .filter(Boolean).join(' ').toLowerCase()
const inStatus = (s: Sheet, f: StatusF) =>
  f === 'all' || (f === 'closed' ? !!s.closed : f === 'settled' ? s.settled && !s.closed : !s.settled && !s.closed)

export default function SheetsPage() {
  const { book, mutate, toast, vehicleF, setVehicleF } = useBook()
  const { inMonth } = useMonth()
  const router = useRouter()
  const newSheet = useNewSheet()
  const phone = useMedia('(max-width:760px)')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<StatusF>('all')
  const [shown, setShown] = useState(PAGE)
  const regs = [...new Set(book.sheets.map((s) => s.vehicle).filter(Boolean))].sort()

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
  const base = book.sheets
    .filter((s) => !isEmptySheet(s) && inMonth(s) && (!vehicleF || s.vehicle === vehicleF))
    .filter((s) => { if (!terms.length) return true; const w = words(s); return terms.every((t) => w.includes(t)) })
  const count = (f: StatusF) => base.filter((s) => inStatus(s, f)).length
  const list = base.filter((s) => inStatus(s, st)).sort((a, b) => (b.from || '').localeCompare(a.from || '') || (b.created || 0) - (a.created || 0))
  const page = list.slice(0, shown)
  const open = (s: Sheet) => router.push(`/dashboard/sheets/${s.id}`)
  const chips: [StatusF, string, string][] = [['all', 'All', 'எல்லாம்'], ['open', 'Open', 'திறந்தது'], ['settled', 'Driver settled', 'டிரைவர் செட்டில்'], ['closed', 'Closed', 'மூடியது']]
  const none = <div className="empty"><B en="No trip sheets match. Clear the search or pick All." ta="ஷீட் இல்லை. தேடலை அழிக்கவும் அல்லது எல்லாம் தேர்வு செய்யவும்." /></div>

  return (
    <>
      <Head title={<B en="Trip sheets" ta="டிரிப் ஷீட்" />} sub={<B en="One sheet per vehicle round, same as your paper book" ta="ஒவ்வொரு டிரிப்புக்கும் ஒரு ஷீட்" />}>
        <div className="actions">
          <SheetSwitcher />
          <label className="note" htmlFor="v2"><B en="Vehicle" ta="வண்டி" /></label>
          <select id="v2" value={vehicleF} onChange={(e) => { setVehicleF(e.target.value); setShown(PAGE) }}>
            <option value="">{T('All vehicles', 'எல்லா வண்டியும்')}</option>
            {regs.map((v) => <option key={v} value={v}>{v}</option>)}
            {vehicleF && !regs.includes(vehicleF) && <option value={vehicleF}>{vehicleF}</option>}
          </select>
          <MonthSelect id="m2" />
        </div>
        <ConfirmButton onConfirm={() => { mutate((b) => { b.sheets = [] }); toast('All sheets deleted / எல்லா ஷீட்டும் நீக்கப்பட்டது') }}>
          <B en="Delete all sheets" ta="எல்லா ஷீட்டும் நீக்கு" />
        </ConfirmButton>
        <button type="button" className="btn" onClick={newSheet}><B en="New trip sheet" ta="புதிய ஷீட்" /></button>
      </Head>

      <section className="panel">
        <div className="find">
          <label className="search">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE) }} placeholder={T('Search vehicle, driver, sheet no., place', 'வண்டி, டிரைவர், ஷீட் எண், ஊர் தேடு')} aria-label="Search trip sheets" />
          </label>
          <div className="chips" role="group" aria-label="Status">
            {chips.map(([k, en, ta]) => (
              <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => { setSt(k); setShown(PAGE) }}>
                {en} <span className="ta">{ta}</span> <b>{count(k)}</b>
              </button>
            ))}
          </div>
        </div>

        {!list.length ? none : phone ? (
          <div className="cards-ph">
            {page.map((s) => {
              const r = calc(s)
              return (
                <button type="button" className="scard" key={s.id} onClick={() => open(s)}>
                  <span className="sc-t"><span className="reg">{s.vehicle || '—'}</span><span className="note">{s.no || '—'}</span><b className={`num ${r.balance < 0 ? 'bad' : ''}`}>{inr(r.balance)}</b></span>
                  <span className="note">{fmtD(s.from)} – {fmtD(s.to)} · {s.driver || '—'}</span>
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
                <th>No.<span className="ta">எண்</span></th><th>Vehicle<span className="ta">வண்டி</span></th><th>Driver<span className="ta">டிரைவர்</span></th>
                <th>Status<span className="ta">நிலை</span></th>
                <th className="num">Dates<span className="ta">தேதி</span></th><th className="num">KM<span className="ta">கி.மீ</span></th>
                <th className="num">km/L<span className="ta">மைலேஜ்</span></th><th className="num">Rent<span className="ta">வாடகை</span></th>
                <th className="num">Expense<span className="ta">செலவு</span></th><th className="num">Balance<span className="ta">மீதி</span></th>
                <th className="num">₹ / km<span className="ta">ஒரு கி.மீ-க்கு மீதி</span></th><th className="num">Rent due<span className="ta">வாடகை பாக்கி</span></th>
                <th />
              </tr></thead>
              <tbody>
                {page.map((s) => {
                  const r = calc(s)
                  return (
                    <tr key={s.id} className="click" onClick={() => open(s)}>
                      <td>{s.no || <span className="mute">—</span>}</td>
                      <td><span className="reg">{s.vehicle || '—'}</span></td>
                      <td>{s.driver || '—'}</td>
                      <td><StatusPill s={s} r={r} /></td>
                      <td className="num">{fmtD(s.from)} – {fmtD(s.to)}</td>
                      <td className="num">{r.km ? nf(r.km) : '—'}</td>
                      <td className="num">{r.mileage ? r.mileage.toFixed(2) : '—'}</td>
                      <td className="num">{inr(r.rent)}</td>
                      <td className="num">{inr(r.expense)}</td>
                      <td className={`num ${r.balance < 0 ? 'bad' : ''}`} style={{ fontWeight: 600 }}>{inr(r.balance)}</td>
                      <td className="num">{r.perKm ? r.perKm.toFixed(2) : '—'}</td>
                      <td className="num">{r.pending ? <span className="warn">{inr(r.pending)}</span> : <span className="ok">✓</span>}</td>
                      <td>
                        {!s.closed && (
                          <ConfirmButton onConfirm={() => { mutate((b) => { b.sheets = b.sheets.filter((x) => x.id !== s.id) }); toast('Sheet deleted / ஷீட் நீக்கப்பட்டது') }}>
                            <B en="Delete" ta="நீக்கு" />
                          </ConfirmButton>
                        )}
                      </td>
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
              <B en={`Show ${Math.min(PAGE, list.length - shown)} more`} ta={`இன்னும் ${Math.min(PAGE, list.length - shown)} காட்டு`} /> <span className="note">({shown} / {list.length})</span>
            </button>
          </div>
        )}
      </section>
    </>
  )
}
