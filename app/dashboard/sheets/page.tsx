'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { byNumber, calc } from '@/lib/convoy/calc'
import { isEmptySheet, isReady } from '@/lib/convoy/finish'
import { fmtD, inr, nf, T } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { SheetSwitcher } from '@/components/convoy/SheetSwitcher'
import { useNewSheet } from '@/components/convoy/useNewSheet'
import { B, ConfirmButton, DriverLines, Head, MonthSelect, Plate, StatusPill, useMedia, useMonth } from '@/components/convoy/ui'

type StatusF = 'all' | 'open' | 'settled' | 'ready' | 'closed'
const PAGE = 60
const words = (s: Sheet) => [s.no, s.paperNo, s.vehicle, s.vehicle.replace(/\s/g, ''), s.driver, s.driver2, s.cleaner, ...s.loads.flatMap((l) => [l.from, l.to, l.goods, l.party])]
  .filter(Boolean).join(' ').toLowerCase()
const inStatus = (s: Sheet, f: StatusF) =>
  f === 'all' || (f === 'closed' ? !!s.closed : f === 'ready' ? isReady(s) : f === 'settled' ? s.settled && !s.closed : !s.settled && !s.closed)

/** Start date on line 1, end date on line 2 (one line on very wide screens). */
const Dates = ({ s }: { s: Sheet }) =>
  s.from || s.to ? <span className="dts"><span>{fmtD(s.from)}</span><span className="sep"> – </span><span>{fmtD(s.to)}</span></span> : <>—</>

export default function SheetsPage() {
  const { book, mutate, toast, vehicleF, setVehicleF, can } = useBook()
  const { inMonth } = useMonth()
  const router = useRouter()
  const newSheet = useNewSheet()
  // table down to 981 px; cards on upright tablets and phones (turning the tablet switches by itself)
  const cards = useMedia('(max-width:980px)')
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
  // sheet number order: grouped by truck, 001 first
  const list = base.filter((s) => inStatus(s, st)).sort(byNumber)
  const page = list.slice(0, shown)
  const open = (s: Sheet) => router.push(`/dashboard/sheets/${s.id}`)
  const chips: [StatusF, string, string][] = [['all', 'All', 'எல்லாம்'], ['open', 'Open', 'ஓப்பன்'], ['settled', 'Driver settled', 'டிரைவர் செட்டில்'], ['closed', 'Closed', 'க்ளோஸ் ஆச்சு']]
  if (st === 'ready') chips.splice(3, 0, ['ready', 'Ready to close', 'க்ளோஸ் ரெடி'])
  const none = <div className="empty"><B en="No trip sheets match. Clear the search or pick All." ta="ஷீட் இல்லை. தேடலை அழிக்கவும் அல்லது எல்லாம் தேர்வு செய்யவும்." /></div>
  const openN = real.filter((s) => !s.closed).length
  const delOne = (s: Sheet) => { mutate((b) => { b.sheets = b.sheets.filter((x) => x.id !== s.id) }); toast('Sheet deleted / ஷீட் டெலீட் ஆனது') }

  return (
    <>
      <Head title={<B en="Trip sheets" ta="டிரிப் ஷீட்" />} sub={<B en={`${real.length} sheets · ${openN} open`} ta={`${real.length} ஷீட் · ${openN} ஓப்பன்`} />}>
        {can.owner && openN > 0 && (
          <ConfirmButton onConfirm={() => { mutate((b) => { b.sheets = b.sheets.filter((s) => s.closed) }); toast('Open sheets deleted / ஓப்பன் ஷீட் டெலீட் ஆனது') }}>
            <B en="Delete all sheets" ta="எல்லா ஷீட்டும் டெலீட்" />
          </ConfirmButton>
        )}
        {can.edit && <button type="button" className="btn" onClick={newSheet}>+ <B en="New trip sheet" ta="புதிய ஷீட்" /></button>}
      </Head>

      <div className="filters">
        <SheetSwitcher />
        <span className="fsel">
          <label className="note" htmlFor="v2"><B en="Vehicle" ta="வண்டி" /></label>
          <select id="v2" value={vehicleF} onChange={(e) => { setVehicleF(e.target.value); setShown(PAGE) }}>
            <option value="">{T('All trucks', 'எல்லா வண்டியும்')}</option>
            {regs.map((v) => <option key={v} value={v}>{v}</option>)}
            {vehicleF && !regs.includes(vehicleF) && <option value={vehicleF}>{vehicleF}</option>}
          </select>
        </span>
        <span className="fsel"><MonthSelect id="m2" /></span>
        <label className="search grow">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE) }} placeholder={T('Search truck, driver, sheet no., memo no., place', 'வண்டி, டிரைவர், ஷீட் எண், மெமோ, ஊர் தேடு')} aria-label="Search trip sheets" />
        </label>
      </div>
      <div className="chips st-chips" role="group" aria-label="Status">
        {chips.map(([k, en, ta]) => (
          <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => { setSt(k); setShown(PAGE) }}>
            {en} <span className="ta">{ta}</span> <b>{count(k)}</b>
          </button>
        ))}
      </div>

      <section className="panel">
        {!list.length ? none : cards ? (
          <div className="cards-ph">
            {page.map((s) => {
              const r = calc(s)
              return (
                <button type="button" className="scard" key={s.id} onClick={() => open(s)}>
                  <span className="sc-t"><b className="mono">{s.no || '—'}</b>{s.vehicle && <Plate reg={s.vehicle} />}<b className={`num ${r.balance < 0 ? 'bad' : 'c-blue'}`}>{inr(r.balance)}</b></span>
                  <span className="note">{s.from || s.to ? `${fmtD(s.from)} – ${fmtD(s.to)}` : '—'}</span>
                  <span className="note">{[s.driver ? 'D1 ' + s.driver : '', s.driver2 ? 'D2 ' + s.driver2 : ''].filter(Boolean).join(' · ') || '—'}</span>
                  <span className="sc-b">
                    <StatusPill s={s} r={r} />
                    {r.pending > 0 && <span className="note warn"><B en={'Rent due ' + inr(r.pending)} ta="வாடகை பெண்டிங்" /></span>}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="tblwrap">
            <table className="sheets-t">
              <thead><tr>
                <th>No.<span className="ta">எண்</span></th>
                <th>Vehicle<span className="ta">வண்டி</span></th>
                <th className="c-drv">Driver<span className="ta">டிரைவர்</span></th>
                <th>Status<span className="ta">நிலை</span></th>
                <th className="num">Dates<span className="ta">தேதி</span></th>
                <th className="num c-km">KM<span className="ta">கி.மீ</span></th>
                <th className="num c-kml">km/L<span className="ta">மைலேஜ்</span></th>
                <th className="num">Rent<span className="ta">வாடகை</span></th>
                <th className="num c-exp">Expense<span className="ta">செலவு</span></th>
                <th className="num">Balance<span className="ta">பேலன்ஸ்</span></th>
                <th className="num c-pkm">₹ / km<span className="ta">ஒரு கி.மீ-க்கு</span></th>
                <th className="num">Rent due<span className="ta">வாடகை பெண்டிங்</span></th>
                {can.owner && <th className="c-del" />}
              </tr></thead>
              <tbody>
                {page.map((s) => {
                  const r = calc(s)
                  return (
                    <tr key={s.id} className="click" onClick={() => open(s)}>
                      <td><b className="mono">{s.no || '—'}</b></td>
                      <td>{s.vehicle ? <Plate reg={s.vehicle} /> : '—'}</td>
                      <td className="c-drv"><DriverLines s={s} /></td>
                      <td><StatusPill s={s} r={r} two /></td>
                      <td className="num"><Dates s={s} /></td>
                      <td className="num c-km">{r.km ? nf(r.km) : '—'}</td>
                      <td className="num c-kml">{r.mileage ? r.mileage.toFixed(2) : '—'}</td>
                      <td className="num">{inr(r.rent)}</td>
                      <td className="num c-exp">{inr(r.expense)}</td>
                      <td className={`num ${r.balance < 0 ? 'bad' : ''}`}><b>{inr(r.balance)}</b></td>
                      <td className="num c-pkm">{r.perKm ? r.perKm.toFixed(2) : '—'}</td>
                      <td className="num">{r.pending ? <b className="warn">{inr(r.pending)}</b> : <span className="ok">✓</span>}</td>
                      {can.owner && (
                        <td className="c-del">
                          {!s.closed && <ConfirmButton onConfirm={() => delOne(s)}><B en="Delete" ta="டெலீட்" /></ConfirmButton>}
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
