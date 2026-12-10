'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { attention, grouped } from '@/lib/convoy/attention'
import { calc, monthOf } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fmtD, inr, monLbl, num, today } from '@/lib/convoy/format'
import { avgMileage } from '@/lib/convoy/fleet'
import { parties } from '@/lib/convoy/parties'
import { useBook } from '@/components/convoy/BookProvider'
import { B, Head, Plate, SecHead, StatusPill } from '@/components/convoy/ui'

export default function OverviewPage() {
  const { book, setVehicleF, setMonthF } = useBook()
  const router = useRouter()
  const [allWarn, setAllWarn] = useState(false)

  // Overview always covers every trip sheet (month filter lives on the Trip sheets page)
  const sheets = book.sheets.filter((s) => !isEmptySheet(s))
  const R = sheets.map((s) => ({ s, r: calc(s) }))
  const t = { rent: 0, exp: 0, bal: 0, days: 0, loads: 0, diesel: 0, pending: 0, cat: {} as Record<string, number>, comm: 0, lu: 0, bata: 0 }
  R.forEach(({ s, r }) => {
    t.rent += r.rent; t.exp += r.expense; t.bal += r.balance; t.days += r.days; t.diesel += r.cat.diesel; t.pending += r.pending
    Object.entries(r.cat).forEach(([k, v]) => { t.cat[k] = (t.cat[k] || 0) + v })
    t.comm += r.comm; t.lu += r.loading + r.unloading; t.bata += r.bata + r.cleanerBata
    t.loads += s.loads.filter((l) => num(l.rent)).length
  })
  const P = parties(book)
  const owing = P.filter((p) => p.due)
  let oldest = 0
  R.forEach(({ s }) => s.loads.forEach((l) => {
    const due = num(l.rent) - (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
    const d = l.date || s.from
    if (due > 0 && d) oldest = Math.max(oldest, Math.floor((Date.parse(today()) - Date.parse(d)) / 864e5))
  }))

  // trucks this month (or the latest month with trips)
  const months = [...new Set(sheets.map(monthOf))].filter((m) => m !== 'Undated').sort()
  const mon = months.includes(today().slice(0, 7)) ? today().slice(0, 7) : months[months.length - 1] || today().slice(0, 7)
  const thisMonth = R.filter(({ s }) => monthOf(s) === mon)
  const trucks = Object.values(thisMonth.reduce((m, { s, r }) => {
    const k = s.vehicle || '—'
    const g = (m[k] ||= { reg: k, n: 0, rent: 0, bal: 0, km: 0, l: 0, open: 0, settled: 0 })
    g.n++; g.rent += r.rent; g.bal += r.balance
    if (r.km && r.litres) { g.km += r.km; g.l += r.litres }
    if (!s.closed) { g.open++; if (s.settled) g.settled++ }
    return m
  }, {} as Record<string, { reg: string; n: number; rent: number; bal: number; km: number; l: number; open: number; settled: number }>)).sort((a, b) => b.bal - a.bal)
  const openTruck = (reg: string) => { setVehicleF(reg === '—' ? '' : reg); setMonthF(mon); router.push('/dashboard/sheets') }

  const lines = grouped(attention(book))
  const shown = allWarn ? lines : lines.slice(0, 6)
  const openSheets = R.filter(({ s }) => !s.closed).sort((a, b) => (b.s.from || '').localeCompare(a.s.from || '')).slice(0, 6)

  const heads = ([
    ['Diesel', 'டீசல்', t.cat.diesel || 0], ['Toll', 'பாலம்', t.cat.toll || 0],
    ['Driver bata + commission', 'டிரைவர் படி + கமிஷன்', t.bata + t.comm],
    ['RTO & PC', 'ஆர்.டி.ஓ / பி.சி', (t.cat.rto || 0) + (t.cat.pc || 0)],
    ['Other expenses', 'இதர செலவு', (t.cat.other || 0) + (t.cat.extra || 0) + (t.cat.naka || 0)],
    ['Loading & unloading', 'ஏற்று / இறக்கு கூலி', t.lu], ['Workshop', 'பட்டறை', t.cat.workshop || 0],
  ] as [string, string, number][]).filter((h) => h[2] > 0).sort((a, b) => b[2] - a[2])
  const mx = Math.max(1, ...heads.map((h) => h[2]))
  const nTrucks = new Set(sheets.map((s) => s.vehicle).filter(Boolean)).size

  return (
    <>
      <Head title={<B en="Overview" ta="மொத்த கணக்கு" />} sub={<B en={`All months · ${nTrucks} trucks · ${thisMonth.length} trip sheets in ${monLbl(mon).split(' / ')[0]}`} ta="எல்லா மாதமும்" />}>
        <button type="button" className="searchbox" onClick={() => window.dispatchEvent(new Event('pm-search'))}>
          <span><B en="Search sheet, truck, party, driver…" ta="தேடு" /></span><kbd>Ctrl K</kbd>
        </button>
      </Head>
      <section className="kpis">
        <div className="kpi">
          <span className="kt"><B en="Rent" ta="வாடகை" /></span><span className="val c-green">{inr(t.rent)}</span>
          <span className="note">{t.loads} <B en="loads" ta="லோடுகள்" /></span>
        </div>
        <div className="kpi">
          <span className="kt"><B en="Expense" ta="செலவு" /></span><span className="val c-red">{inr(t.exp)}</span>
          <span className="note">{t.rent ? Math.round((t.exp / t.rent) * 100) : 0}% <B en="of rent" ta="வாடகையில்" /> · <B en={`diesel ${t.exp ? Math.round((t.diesel / t.exp) * 100) : 0}%`} ta="டீசல்" /></span>
        </div>
        <div className="kpi">
          <span className="kt"><B en="Profit" ta="லாபம்" /></span><span className={`val ${t.bal < 0 ? 'bad' : 'c-blue'}`}>{inr(t.bal)}</span>
          <span className="note">{t.days ? <B en={`${inr(t.bal / t.days)} per day per truck`} ta="ஒரு நாள் ஒரு வண்டி" /> : '—'}</span>
        </div>
        <div className="kpi">
          <span className="kt"><B en="Party pending" ta="பார்ட்டி பாக்கி" /></span>
          {t.pending ? <span className="val c-orange">{inr(t.pending)}</span> : <span className="val ok">✓ <B en="All received" ta="முழுசா வந்தாச்சு" /></span>}
          <span className="note">{t.pending ? <B en={`${owing.length} parties · oldest ${oldest} days`} ta="பார்ட்டி · பழையது" /> : <B en="No rent due" ta="பாக்கி இல்லை" />}</span>
        </div>
      </section>

      <section className="ov-grid">
        <div className="panel">
          <h2><B en={mon === today().slice(0, 7) ? 'Trucks this month' : `Trucks · ${monLbl(mon).split(' / ')[0]}`} ta="வண்டி வாரியாக" /><button type="button" className="link" style={{ marginLeft: 'auto' }} onClick={() => router.push('/dashboard/reports')}><B en="All reports" ta="ரிப்போர்ட்" /></button></h2>
          {trucks.length ? (
            <div className="tblwrap">
              <table className="ov-t">
                <thead><tr><th>Truck<span className="ta">வண்டி</span></th><th className="num">Trips<span className="ta">டிரிப்</span></th><th className="num">Rent<span className="ta">வாடகை</span></th><th className="num">Profit<span className="ta">லாபம்</span></th><th className="num">km/L</th><th>Status<span className="ta">நிலை</span></th></tr></thead>
                <tbody>
                  {trucks.map((g) => {
                    const kml = g.l ? g.km / g.l : 0
                    const usual = g.reg !== '—' ? avgMileage(g.reg, book.sheets) : 0
                    const low = kml && usual && kml < usual * 0.9
                    return (
                      <tr key={g.reg} className="click" onClick={() => openTruck(g.reg)}>
                        <td>{g.reg === '—' ? '—' : <Plate reg={g.reg} />}</td>
                        <td className="num">{g.n}</td>
                        <td className="num">{inr(g.rent)}</td>
                        <td className={`num ${g.bal < 0 ? 'bad' : 'c-blue'}`}><b>{inr(g.bal)}</b></td>
                        <td className={`num ${low ? 'bad' : ''}`}>{kml ? kml.toFixed(2) : '—'}{low ? ' ↓' : ''}</td>
                        <td>{g.open - g.settled > 0 ? <span className="pill warn">{g.open - g.settled} <B en="open" ta="திறந்தது" /></span>
                          : g.open ? <span className="pill settled">✓ <B en="Settled" ta="செட்டில்" /></span>
                            : <span className="pill closed">✓ <B en="All closed" ta="எல்லாம் மூடியது" /></span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="empty"><B en="No trip sheets yet." ta="இன்னும் ஷீட் இல்லை." /></div>}
        </div>

        <div className="panel">
          <h2><B en="Needs attention" ta="கவனிக்க வேண்டியது" />{lines.length > 0 && <span className="meta">{lines.length}</span>}</h2>
          {lines.length ? (
            <ul className="attn">
              {shown.map((a, i) => (
                <li key={i} className={a.lvl} onClick={() => router.push(a.href)} role="link" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') router.push(a.href) }}>
                  <i aria-hidden="true">{a.lvl === 'blue' ? 'i' : a.kind === 'mileage' ? '↓' : '!'}</i>
                  <div><b><B en={a.en} ta={a.ta} /></b><span className="note">{a.sub}</span></div>
                </li>
              ))}
            </ul>
          ) : <div className="empty ok">✓ <B en="Nothing needs attention" ta="எல்லாம் சரி" /></div>}
          {lines.length > 6 && (
            <div className="secfoot"><button type="button" className="link" onClick={() => setAllWarn(!allWarn)}>{allWarn ? <B en="Show fewer" ta="குறைவாக" /> : <B en={`Show all ${lines.length}`} ta="அனைத்தும் காட்டு" />}</button></div>
          )}
        </div>
      </section>

      <section className="grid2">
        <div className="panel s-blue">
          <SecHead icon="list" en="Open trip sheets" ta="திறந்த ஷீட்கள்" meta={R.filter(({ s }) => !s.closed).length} />
          <div className="mini">
            {openSheets.length ? openSheets.map(({ s, r }) => (
              <button type="button" className="minicard" key={s.id} onClick={() => router.push(`/dashboard/sheets/${s.id}`)}>
                <span className="mc-t"><b className="mono">{s.no || '—'}</b>{s.vehicle && <Plate reg={s.vehicle} />}<b className={`num ${r.balance < 0 ? 'bad' : 'c-blue'}`}>{inr(r.balance)}</b></span>
                <span className="mc-b"><span className="note">{fmtD(s.from)} – {fmtD(s.to)} · {s.driver || '—'}</span><StatusPill s={s} r={r} /></span>
              </button>
            )) : <div className="empty"><B en="No open trip sheets." ta="திறந்த ஷீட் இல்லை." /></div>}
          </div>
          <div className="secfoot"><button type="button" className="link" onClick={() => { setVehicleF(''); router.push('/dashboard/sheets') }}><B en="All trip sheets →" ta="எல்லாம் பார்" /></button></div>
        </div>
        <div className="panel s-red">
          <SecHead icon="receipt" en="Where the money went" ta="செலவு விவரம்" />
          <div className="bars">
            {heads.length ? heads.map((h) => (
              <div className="barrow" key={h[0]}>
                <span>{h[0]}<br /><span className="ta">{h[1]}</span></span>
                <div className="track"><span style={{ width: `${(h[2] / mx) * 100}%` }} /></div>
                <span className="num">{inr(h[2])}</span>
              </div>
            )) : <div className="note"><B en="No expenses yet." ta="செலவு இல்லை." /></div>}
          </div>
        </div>
      </section>
    </>
  )
}
