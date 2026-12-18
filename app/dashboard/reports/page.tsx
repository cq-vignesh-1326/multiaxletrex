'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { truckCosts } from '@/lib/convoy/accounts'
import { calc, monthOf, repGroups, type RepBy, type RepGroup, type RepKey } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { avgMileage } from '@/lib/convoy/fleet'
import { fmtD, inr, MON, monLbl, nf, today } from '@/lib/convoy/format'
import { partyKey, partyLoads } from '@/lib/convoy/parties'
import { downloadTablePdf } from '@/lib/convoy/pdf'
import { settingsOf } from '@/lib/convoy/settings'
import type { Book, Sheet } from '@/lib/convoy/types'
import { download, xlsx, type Cell } from '@/lib/convoy/xlsx'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { Analysis } from '@/components/convoy/Analysis'
import { B, Head, Plate } from '@/components/convoy/ui'

type Tab = RepBy | 'party' | 'diesel'
const TABS: [Tab, string, string][] = [
  ['vehicle', 'By truck', 'வண்டி வாரியாக'], ['month', 'By month', 'மாதம் வாரியாக'], ['route', 'By route', 'வழி வாரியாக'],
  ['party', 'By party', 'பார்ட்டி வாரியாக'], ['driver', 'By driver', 'டிரைவர் வாரியாக'], ['diesel', 'Diesel and mileage', 'டீசல் / மைலேஜ்'],
]
const dateOf = (s: Sheet) => s.from || s.to || ''
const ymShift = (d: number) => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() + d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}` }
const PRESETS: [string, string, () => [string, string]][] = [
  ['This month', 'இந்த மாதம்', () => [ymShift(0) + '-01', '']],
  ['Last 3 months', '3 மாதம்', () => [ymShift(-2) + '-01', '']],
  ['This year', 'இந்த வருடம்', () => [today().slice(0, 4) + '-01-01', '']],
  ['All', 'எல்லாம்', () => ['', '']],
]

type Opt<K extends string> = [K, string, string]
const RP_BY: Opt<RepBy>[] = [['vehicle', 'Truck', 'வண்டி'], ['driver', 'Driver', 'டிரைவர்'], ['month', 'Month', 'மாதம்'], ['route', 'Route', 'வழி']]
const RP_SORT: Opt<RepKey>[] = [
  ['bal', 'Balance', 'பேலன்ஸ்'], ['margin', 'Margin %', 'லாபம் %'], ['perKm', '₹ per km', 'ஒரு கி.மீ-க்கு பேலன்ஸ்'], ['mileage', 'Mileage km/L', 'மைலேஜ்'],
  ['rent', 'Rent', 'வரவு'], ['exp', 'Expense', 'செலவு'], ['diesel', 'Diesel', 'டீசல்'], ['toll', 'Toll', 'பாலம்'], ['pending', 'Rent due', 'வாடகை பெண்டிங்'],
  ['n', 'Trips', 'டிரிப்'], ['km', 'Distance km', 'கி.மீ'], ['perDay', '₹ per day', 'ஒரு நாளுக்கு பேலன்ஸ்'],
]
const COST: [keyof RepGroup, string, string, string][] = [
  ['diesel', 'Diesel', 'டீசல்', '--c1'], ['toll', 'Toll', 'பாலம்', '--c2'], ['comm', 'Commission', 'கமிஷன்', '--c3'],
  ['bata', 'Bata', 'படி', '--c4'], ['rto', 'RTO / PC / naka', 'ஆர்.டி.ஓ / பி.சி', '--c5'], ['other', 'Other', 'இதர', '--c6'],
]
const CMP_ROWS: Opt<RepKey | 'bata' | 'rto'>[] = [
  ['n', 'Trips', 'டிரிப்'], ['km', 'Distance', 'தூரம்'], ['rent', 'Rent', 'வரவு'], ['exp', 'Expense', 'செலவு'], ['bal', 'Balance', 'பேலன்ஸ்'],
  ['margin', 'Margin %', 'லாபம் %'], ['perKm', '₹ per km', 'ஒரு கி.மீ-க்கு பேலன்ஸ்'], ['mileage', 'Mileage', 'மைலேஜ்'], ['diesel', 'Diesel', 'டீசல்'],
  ['toll', 'Toll', 'பாலம்'], ['bata', 'Bata', 'படி'], ['rto', 'RTO / PC / naka', 'ஆர்.டி.ஓ'], ['pending', 'Rent due', 'பெண்டிங்'], ['perDay', '₹ per day', 'ஒரு நாளுக்கு பேலன்ஸ்'],
]
const LOWER_BETTER = new Set<string>(['exp', 'diesel', 'toll', 'pending', 'comm', 'bata', 'rto', 'other'])
const T_ = (o?: Opt<string>) => (o ? `${o[1]} / ${o[2]}` : '')
const repFmt = (k: string, v: number) =>
  k === 'margin' ? v.toFixed(1) + '%' : k === 'perKm' ? '₹' + v.toFixed(2) : k === 'mileage' ? (v ? v.toFixed(2) + ' km/L' : '—') : k === 'n' ? String(v) : k === 'km' ? nf(v) + ' km' : inr(v)
const val = (g: RepGroup, k: string) => (g[k as keyof RepGroup] as number) || 0

function Ring({ p }: { p: number }) {
  const v = Math.max(0, Math.min(100, p))
  return <div className="ring" style={{ '--p': v } as React.CSSProperties} role="img" aria-label={`Margin ${p.toFixed(1)} percent`}><span>{p.toFixed(0)}%</span></div>
}

function CostBar({ g }: { g: RepGroup }) {
  if (!g.rent) return <div className="note"><B en="No rent yet" ta="வரவு இல்லை" /></div>
  const bal = Math.max(0, g.bal)
  return (
    <div className="cbar" title="Out of every ₹100 rent">
      {COST.filter((c) => val(g, c[0]) > 0).map((c) => {
        const v = val(g, c[0])
        return <span key={c[0]} style={{ width: `${(v / g.rent) * 100}%`, background: `var(${c[3]})` }} title={`${c[1]} ${inr(v)} (${((v / g.rent) * 100).toFixed(1)}%)`} />
      })}
      <span style={{ width: `${(bal / g.rent) * 100}%`, background: 'var(--ok)' }} title={`Balance ${inr(g.bal)}`} />
    </div>
  )
}

export default function ReportsPage() {
  const { book } = useBook()
  const [tab, setTab] = useState<Tab>('vehicle')
  const [more, setMore] = useState(false)
  const [[from, to], setRange] = useState<[string, string]>(['', ''])
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('tab')
    if (TABS.some((x) => x[0] === t)) { setTab(t as Tab); setMore(true) }
  }, [])
  const list = book.sheets.filter((s) => !isEmptySheet(s) && (!from || dateOf(s) >= from) && (!to || dateOf(s) <= to))
  const biz = settingsOf(book).biz.name
  const tabName = TABS.find((x) => x[0] === tab)!
  const rangeTxt = from || to ? `${from ? fmtD(from) : 'start'} – ${to ? fmtD(to) : fmtD(today())}` : 'All dates'
  const rows = tableRows(tab, list, book, from, to)
  const file = `report-${tab}-${today()}`
  const preset = PRESETS.find((p) => { const [f, t] = p[2](); return f === from && t === to })

  return (
    <>
      <Head title={<B en="Reports" ta="ரிப்போர்ட்" />} sub={<B en="How the business is doing" ta="தொழில் எப்படி போகுது" />} />
      <Analysis />
      <details className="panel more-rep" open={more} onToggle={(e) => setMore((e.target as HTMLDetailsElement).open)}>
        <summary><B en="More reports · by route, party, driver, diesel" ta="மேலும் ரிப்போர்ட்" /> <span className="note">{list.length} <B en="trip sheets" ta="ஷீட்கள்" /> · {rangeTxt}</span></summary>
      <div className="more-b">
      <div className="actions">
        <button type="button" className="ghost" onClick={() => download(xlsx([{ name: tabName[1], rows }]), file + '.xlsx')}><B en="Excel" ta="எக்செல்" /></button>
        <button type="button" className="ghost" onClick={() => downloadTablePdf(`Report · ${tabName[1]}`, rangeTxt, rows, file + '.pdf', biz)}>PDF</button>
      </div>
      <div className="rp-ctl">
        <div className="seg" role="group" aria-label="Date range">
          {PRESETS.map(([en, ta, f]) => <button type="button" key={en} className={preset?.[0] === en ? 'on' : ''} onClick={() => setRange(f())}><B en={en} ta={ta} /></button>)}
        </div>
        <span className="rng"><DateInput value={from} onChange={(v) => setRange([v, to])} label="From date" /> <span className="note">–</span> <DateInput value={to} onChange={(v) => setRange([from, v])} label="To date" /></span>
      </div>
      <nav className="tabs" role="tablist" aria-label="Report">
        {TABS.map(([k, en, ta]) => <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><B en={en} ta={ta} /></button>)}
      </nav>
      {tab !== 'party' && tab !== 'diesel' && <ProfitChart list={list} />}
      {tab === 'party' ? <PartyView list={list} /> : tab === 'diesel' ? <DieselView list={list} book={book} /> : <GroupView by={tab} list={list} book={book} from={from} to={to} />}
      </div>
      </details>
    </>
  )
}

/** The rows behind the Excel / PDF download for each tab. */
function tableRows(tab: Tab, list: Sheet[], book: Book, from: string, to: string): Cell[][] {
  if (tab === 'party') {
    return [['Party', 'Loads', 'Rent', 'Received', 'Pending', 'Oldest due (days)'], ...partyRows(list).map((p) => [p.name, p.n, p.rent, p.got, p.due, p.oldest || null])]
  }
  if (tab === 'diesel') {
    return [['Truck', 'Sheets', 'Km', 'Litres', 'Diesel ₹', 'km/L', 'Usual km/L', 'Diesel ₹ per km'], ...dieselRows(list, book).map((d) => [d.reg, d.n, d.km, Math.round(d.l), d.amt, d.kml ? +d.kml.toFixed(2) : null, d.usual ? +d.usual.toFixed(2) : null, d.km ? +(d.amt / d.km).toFixed(2) : null])]
  }
  const G = repGroups(list, tab).sort((a, b) => (tab === 'month' ? a.k.localeCompare(b.k) : b.bal - a.bal))
  const costs = tab === 'vehicle' ? truckCosts(book, from, to) : {}
  const cost = (k: string) => Object.values(costs[k] || {}).reduce((a, v) => a + v, 0)
  return [
    [RP_BY.find((o) => o[0] === tab)![1], 'Trips', 'Km', 'Rent', 'Expense', 'Balance', 'Margin %', '₹ per km', 'km/L', 'Rent due', ...(tab === 'vehicle' ? ['Business costs', 'Real profit'] : [])],
    ...G.map((g) => [g.label, g.n, g.km, g.rent, g.exp, g.bal, +g.margin.toFixed(1), +g.perKm.toFixed(2), g.mileage ? +g.mileage.toFixed(2) : null, g.pending, ...(tab === 'vehicle' ? [cost(g.k), g.bal - cost(g.k)] : [])]),
  ]
}

/** Profit (balance) of the trip sheets in each month: one bar per month, below the line when a month lost money. */
function ProfitChart({ list }: { list: Sheet[] }) {
  const map: Record<string, number> = {}
  list.forEach((s) => { const m = monthOf(s); if (m !== 'Undated') map[m] = (map[m] || 0) + calc(s).balance })
  const have = Object.keys(map).sort()
  // every month from the first to the last, so a month without trips shows as an empty slot
  const ms: string[] = []
  for (let m = have[0]; m && m <= have[have.length - 1]; ) {
    ms.push(m)
    const d = new Date(+m.slice(0, 4), +m.slice(5, 7), 1)
    m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  ms.splice(0, Math.max(0, ms.length - 12))
  ms.forEach((m) => { map[m] ||= 0 })
  if (ms.length < 2) return null
  const max = Math.max(1, ...ms.map((m) => map[m]))
  const min = Math.min(0, ...ms.map((m) => map[m]))
  const span = max - min
  const best = ms.reduce((a, m) => (map[m] > map[a] ? m : a), ms[0])
  return (
    <section className="panel">
      <h2><B en="Profit by month" ta="மாத லாபம்" /><span className="meta">{ms.length > 1 ? `${MON[+ms[0].slice(5, 7) - 1]} – ${MON[+ms[ms.length - 1].slice(5, 7) - 1]}` : ''}</span></h2>
      <div className="mchart" role="img" aria-label={`Profit by month: ${ms.map((m) => `${monLbl(m).split(' / ')[0]} ${inr(map[m])}`).join(', ')}`}>
        {ms.map((m) => {
          const v = map[m]
          const zero = (max / span) * 100
          return (
            <div className="mc-col" key={m} tabIndex={0}>
              <div className="mc-plot">
                <span className="mc-zero" style={{ top: `${zero}%` }} />
                <span className={`mc-bar ${v < 0 ? 'neg' : ''}`} style={v >= 0 ? { bottom: `${100 - zero}%`, height: `${(v / span) * 100}%` } : { top: `${zero}%`, height: `${(-v / span) * 100}%` }} />
                <span className="mc-tip">{monLbl(m).split(' / ')[0]}<b>{inr(v)}</b></span>
              </div>
              {(m === best || m === ms[ms.length - 1]) && <span className="mc-v num">{inr(v)}</span>}
              <span className="mc-l">{MON[+m.slice(5, 7) - 1]}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function partyRows(list: Sheet[]) {
  const map: Record<string, { name: string; n: number; rent: number; got: number; due: number; oldest: number }> = {}
  partyLoads(list).forEach((l) => {
    const k = l.load.party ? partyKey(l.load.party) : '—'
    const g = (map[k] ||= { name: l.load.party?.trim() || 'No party name', n: 0, rent: 0, got: 0, due: 0, oldest: 0 })
    g.n++; g.rent += l.rent; g.got += l.got; g.due += l.due
    if (l.due) g.oldest = Math.max(g.oldest, l.days)
  })
  return Object.values(map).sort((a, b) => b.rent - a.rent)
}

function PartyView({ list }: { list: Sheet[] }) {
  const router = useRouter()
  const P = partyRows(list)
  return (
    <section className="panel">
      <h2><B en="Rent by party" ta="பார்ட்டி வாரியாக வாடகை" /></h2>
      {!P.length ? <div className="empty"><B en="No loads in this period." ta="லோடு இல்லை." /></div> : (
        <div className="tblwrap"><table>
          <thead><tr><th>Party<span className="ta">பார்ட்டி</span></th><th className="num">Loads<span className="ta">லோடு</span></th><th className="num">Rent<span className="ta">வாடகை</span></th><th className="num">Received<span className="ta">வந்தது</span></th><th className="num">Pending<span className="ta">பெண்டிங்</span></th><th className="num">Oldest due<span className="ta">பழையது</span></th></tr></thead>
          <tbody>{P.map((p) => (
            <tr key={p.name} className={p.name === 'No party name' ? '' : 'click'} onClick={() => p.name !== 'No party name' && router.push(`/dashboard/parties/${encodeURIComponent(partyKey(p.name))}`)}>
              <td><b>{p.name}</b></td><td className="num">{p.n}</td><td className="num">{inr(p.rent)}</td><td className="num">{inr(p.got)}</td>
              <td className="num">{p.due ? <b className="warn">{inr(p.due)}</b> : <span className="ok">✓</span>}</td><td className="num">{p.due ? `${p.oldest} days` : '—'}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td><B en="Total" ta="மொத்தம்" /></td><td className="num">{P.reduce((a, p) => a + p.n, 0)}</td><td className="num">{inr(P.reduce((a, p) => a + p.rent, 0))}</td><td className="num">{inr(P.reduce((a, p) => a + p.got, 0))}</td><td className="num">{inr(P.reduce((a, p) => a + p.due, 0))}</td><td /></tr></tfoot>
        </table></div>
      )}
    </section>
  )
}

function dieselRows(list: Sheet[], book: Book) {
  const map: Record<string, { reg: string; n: number; km: number; l: number; amt: number; kml: number; usual: number; sheets: { s: Sheet; kml: number }[] }> = {}
  list.forEach((s) => {
    const r = calc(s)
    const g = (map[s.vehicle || '—'] ||= { reg: s.vehicle || '—', n: 0, km: 0, l: 0, amt: 0, kml: 0, usual: 0, sheets: [] })
    g.n++; g.amt += r.cat.diesel
    if (r.km && r.litres) { g.km += r.km; g.l += r.litres; g.sheets.push({ s, kml: r.mileage }) }
  })
  return Object.values(map).map((g) => ({ ...g, kml: g.l ? g.km / g.l : 0, usual: g.reg !== '—' ? avgMileage(g.reg, book.sheets) : 0 })).sort((a, b) => b.amt - a.amt)
}

function DieselView({ list, book }: { list: Sheet[]; book: Book }) {
  const router = useRouter()
  const pct = settingsOf(book).remind.mileage
  const D = dieselRows(list, book)
  const low = D.flatMap((d) => d.sheets.filter((x) => d.usual && x.kml < d.usual * (1 - pct / 100)).map((x) => ({ ...x, usual: d.usual })))
  return (
    <>
      <section className="panel">
        <h2><B en="Diesel and mileage by truck" ta="வண்டி வாரியாக டீசல்" /></h2>
        {!D.length ? <div className="empty"><B en="No trip sheets in this period." ta="ஷீட் இல்லை." /></div> : (
          <div className="tblwrap"><table>
            <thead><tr><th>Truck<span className="ta">வண்டி</span></th><th className="num">Sheets<span className="ta">ஷீட்</span></th><th className="num">Km<span className="ta">கி.மீ</span></th><th className="num">Litres<span className="ta">லிட்டர்</span></th><th className="num">Diesel<span className="ta">டீசல்</span></th><th className="num">km/L</th><th className="num">Usual<span className="ta">வழக்கம்</span></th><th className="num">Diesel ₹ / km</th></tr></thead>
            <tbody>{D.map((d) => (
              <tr key={d.reg}>
                <td>{d.reg === '—' ? '—' : <Plate reg={d.reg} />}</td><td className="num">{d.n}</td><td className="num">{d.km ? nf(d.km) : '—'}</td><td className="num">{d.l ? nf(d.l) : '—'}</td>
                <td className="num">{inr(d.amt)}</td>
                <td className={`num ${d.kml && d.usual && d.kml < d.usual * (1 - pct / 100) ? 'bad' : ''}`}><b>{d.kml ? d.kml.toFixed(2) : '—'}</b></td>
                <td className="num">{d.usual ? d.usual.toFixed(2) : '—'}</td><td className="num">{d.km ? '₹' + (d.amt / d.km).toFixed(2) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="note" style={{ padding: '0 18px 14px' }}><B en="km/L counts only sheets with start km, end km and litres. Usual = all sheets of that truck." ta="கி.மீ, லிட்டர் உள்ள ஷீட் மட்டும்." /></div>
      </section>
      <section className="panel">
        <h2><B en={`Mileage dropped (more than ${pct}% below usual)`} ta="மைலேஜ் குறைவு" /><span className="meta">{low.length}</span></h2>
        {!low.length ? <div className="empty ok">✓ <B en="No drops in this period" ta="குறைவு இல்லை" /></div> : (
          <ul className="attn">{low.map((x) => (
            <li key={x.s.id} className="red" role="link" tabIndex={0} onClick={() => router.push(`/dashboard/sheets/${x.s.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') router.push(`/dashboard/sheets/${x.s.id}`) }}>
              <i aria-hidden="true">↓</i><div><b>{x.s.vehicle} · {x.s.no}</b><span className="note">{x.kml.toFixed(2)} km/L (usual {x.usual.toFixed(2)}) · {fmtD(x.s.from)} · check the diesel entries</span></div>
            </li>
          ))}</ul>
        )}
      </section>
    </>
  )
}

function GroupView({ by, list, book, from, to }: { by: RepBy; list: Sheet[]; book: Book; from: string; to: string }) {
  const [sort, setSort] = useState<RepKey>('bal')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [ab, setAb] = useState({ a: '', b: '' })
  const [table, setTable] = useState(false)

  const G = repGroups(list, by).sort((x, y) => (by === 'month' && sort === 'bal' && dir === 'desc' ? y.k.localeCompare(x.k) : (dir === 'desc' ? -1 : 1) * (val(x, sort) - val(y, sort))))
  const costs = by === 'vehicle' ? truckCosts(book, from, to) : {}
  const cost = (k: string) => Object.values(costs[k] || {}).reduce((a, v) => a + v, 0)
  const general = cost('')
  const t: Record<string, number> = {}
  G.forEach((g) => ['n', 'km', 'lk', 'rent', 'exp', 'bal', 'pending', 'diesel', 'toll', 'comm', 'bata', 'rto', 'other', 'days'].forEach((k) => { t[k] = (t[k] || 0) + val(g, k) }))
  const margin = t.rent ? (t.bal / t.rent) * 100 : 0
  const perKm = t.km ? t.bal / t.km : 0
  const mileage = t.km && t.lk ? t.km / t.lk : 0
  const truckCost = G.reduce((a, g) => a + cost(g.k), 0)

  const best = (k: RepKey) => G.filter((g) => val(g, k)).slice().sort((x, y) => val(y, k) - val(x, k))[0]
  const hi: [RepKey, string, string, string][] = [['bal', 'Most profit', 'அதிக லாபம்', '🏆'], ['perKm', 'Best ₹ per km', '1 கி.மீ.க்கு அதிகம்', '🛣️'], ['mileage', 'Best mileage', 'சிறந்த மைலேஜ்', '⛽'], ['pending', 'Most rent due', 'அதிக பெண்டிங்', '⏳']]
  const maxSort = Math.max(1, ...G.map((g) => Math.abs(val(g, sort))))

  const a = G.find((g) => g.k === ab.a) ? ab.a : G[0]?.k || ''
  const b = G.find((g) => g.k === ab.b) && ab.b !== a ? ab.b : G.find((g) => g.k !== a)?.k || ''
  const A = G.find((g) => g.k === a)
  const Bb = G.find((g) => g.k === b)
  const byOpt = RP_BY.find((o) => o[0] === by)!

  const pickSort = (k: RepKey) => {
    if (sort === k) setDir(dir === 'desc' ? 'asc' : 'desc')
    else { setSort(k); setDir(LOWER_BETTER.has(k) ? 'asc' : 'desc') }
  }
  const groupPick = (id: string, v: string, on: (v: string) => void) => (
    <select id={id} value={v} onChange={(e) => on(e.target.value)}>
      {G.map((g) => <option key={g.k} value={g.k}>{g.label}</option>)}
    </select>
  )

  return (
    <>
      <div className="rp-ctl">
        <label className="note" htmlFor="rp-sort"><B en="Sort by" ta="வரிசைப்படுத்து" /></label>
        <select id="rp-sort" value={sort} onChange={(e) => setSort(e.target.value as RepKey)}>
          {RP_SORT.map((o) => <option key={o[0]} value={o[0]}>{T_(o)}</option>)}
        </select>
        <button type="button" className="ghost" onClick={() => setDir(dir === 'desc' ? 'asc' : 'desc')}>
          {dir === 'desc' ? <B en="High → low" ta="அதிகம் → குறைவு" /> : <B en="Low → high" ta="குறைவு → அதிகம்" />}
        </button>
      </div>

      <section className="hls">
        {hi.map(([k, en, ta, ic]) => {
          const g = best(k)
          return (
            <div className="hl" key={k}>
              <div className="hl-i" aria-hidden="true">{ic}</div>
              <div className="hl-b">
                <span className="lbl"><B en={en} ta={ta} /></span>
                <b>{g ? g.label : '—'}</b>
                <span className={`num ${k === 'pending' ? 'warn' : 'ok'}`}>{g ? repFmt(k, val(g, k)) : <B en="Not enough data" ta="போதுமான விவரம் இல்லை" />}</span>
              </div>
            </div>
          )
        })}
      </section>

      <section className="panel">
        <h2><B en="Totals for this view" ta="மொத்தம்" /></h2>
        <div className="tot-strip">
          <div><span className="lbl"><B en="Rent" ta="வரவு" /></span><b>{inr(t.rent || 0)}</b></div>
          <div><span className="lbl"><B en="Expense" ta="செலவு" /></span><b>{inr(t.exp || 0)}</b></div>
          <div><span className="lbl"><B en="Balance" ta="பேலன்ஸ்" /></span><b className={(t.bal || 0) < 0 ? 'bad' : 'ok'}>{inr(t.bal || 0)}</b></div>
          <div><span className="lbl"><B en="Margin" ta="லாபம்" /></span><b>{margin.toFixed(1)}%</b></div>
          <div><span className="lbl">₹ / km</span><b>{perKm ? '₹' + perKm.toFixed(2) : '—'}</b></div>
          <div><span className="lbl"><B en="Mileage" ta="மைலேஜ்" /></span><b>{mileage ? mileage.toFixed(2) : '—'}</b></div>
          {by === 'vehicle' && <>
            <div><span className="lbl"><B en="Business costs (EMI, tax…)" ta="பிசினஸ் செலவு" /></span><b className="c-red">{inr(truckCost + general)}</b></div>
            <div><span className="lbl"><B en="Real profit" ta="உண்மை லாபம்" /></span><b className={(t.bal || 0) - truckCost - general < 0 ? 'bad' : 'ok'}>{inr((t.bal || 0) - truckCost - general)}</b></div>
          </>}
        </div>
        {by === 'vehicle' && <div className="note" style={{ padding: '0 18px 10px' }}><B en={`Real profit = trip balance − business costs from Accounts tagged to the truck${general ? ` (and ${inr(general)} not tagged to any truck)` : ''}.`} ta="உண்மை லாபம் = டிரிப் பேலன்ஸ் − கணக்கு புத்தக செலவு" /></div>}
        <div className="legend">
          {COST.map((c) => <span key={c[0]}><i style={{ background: `var(${c[3]})` }} /><B en={c[1]} ta={c[2]} /></span>)}
          <span><i style={{ background: 'var(--ok)' }} /><B en="Balance kept" ta="பேலன்ஸ்" /></span>
          <span className="note"><B en="Bars show where each ₹100 of rent went" ta="ஒவ்வொரு ₹100 வரவும் எங்கே போனது" /></span>
        </div>
      </section>

      <section className="rcards">
        {G.length ? G.map((g, i) => (
          <article className="rcard" key={g.k}>
            <div className="rc-top">
              <span className={`rank ${i < 3 ? 'r' + (i + 1) : ''}`}>{i + 1}</span>
              <div className="rc-name">
                {by === 'vehicle' ? <span className="reg">{g.label}</span> : <b>{g.label}</b>}
                <span className="note">{g.n} <B en="trips" ta="டிரிப்" />{g.km ? ' · ' + nf(g.km) + ' km' : ''}{by !== 'vehicle' && g.veh.size ? <> · {g.veh.size} <B en="vehicles" ta="வண்டி" /></> : null}</span>
              </div>
              <Ring p={g.margin} />
            </div>
            <div className="rc-big"><span className="lbl"><B en="Balance" ta="பேலன்ஸ்" /></span><span className={`num ${g.bal < 0 ? 'bad' : 'ok'}`}>{inr(g.bal)}</span></div>
            {by === 'vehicle' && cost(g.k) > 0 && <div className="rc-real note"><B en={`− business ${inr(cost(g.k))} = real profit`} ta="உண்மை லாபம்" /> <b className={g.bal - cost(g.k) < 0 ? 'bad' : 'ok'}>{inr(g.bal - cost(g.k))}</b></div>}
            <div className="rc-sort">
              <span className="note">{T_(RP_SORT.find((o) => o[0] === sort))}</span>
              <div className="track"><span style={{ width: `${(Math.abs(val(g, sort)) / maxSort) * 100}%` }} /></div>
              <span className="num">{repFmt(sort, val(g, sort))}</span>
            </div>
            <CostBar g={g} />
            <dl className="rc-m">
              <div><dt><B en="Rent" ta="வரவு" /></dt><dd>{inr(g.rent)}</dd></div>
              <div><dt><B en="Expense" ta="செலவு" /></dt><dd>{inr(g.exp)}</dd></div>
              <div><dt>₹ / km</dt><dd>{g.perKm ? '₹' + g.perKm.toFixed(2) : '—'}</dd></div>
              <div><dt><B en="Mileage" ta="மைலேஜ்" /></dt><dd>{g.mileage ? g.mileage.toFixed(2) : '—'}</dd></div>
              <div><dt><B en="Rent due" ta="பெண்டிங்" /></dt><dd className={g.pending ? 'warn' : ''}>{g.pending ? inr(g.pending) : '✓'}</dd></div>
              <div><dt><B en="Per day" ta="நாள்" /></dt><dd>{g.perDay ? inr(g.perDay) : '—'}</dd></div>
            </dl>
          </article>
        )) : <div className="panel empty"><B en="No trip sheets in this period." ta="இந்த காலத்தில் ஷீட் இல்லை." /></div>}
      </section>

      <section className="panel">
        <h2><B en="Compare" ta="ஒப்பிடு" /></h2>
        <div className="rp-ctl in">
          {G.length > 1 && <>{groupPick('rp-a', a, (v) => setAb({ a: v, b }))}<span className="vs">vs</span>{groupPick('rp-b', b, (v) => setAb({ a, b: v }))}</>}
        </div>
        {A && Bb ? (
          <div className="tblwrap">
            <table className="cmp">
              <thead><tr><th><B en="Measure" ta="அளவு" /></th><th className="num">{A.label}</th><th className="num">{Bb.label}</th><th><B en="Better" ta="சிறந்தது" /></th></tr></thead>
              <tbody>
                {CMP_ROWS.map(([k, en, ta]) => {
                  const x = val(A, k)
                  const y = val(Bb, k)
                  const lower = LOWER_BETTER.has(k)
                  const w = x === y ? 0 : (x > y) !== lower ? 1 : 2
                  const pct = Math.max(x, y) ? (Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y))) * 100 : 0
                  return (
                    <tr key={k}>
                      <td><B en={en} ta={ta} /></td>
                      <td className={`num ${w === 1 ? 'win' : ''}`}>{repFmt(k, x)}</td>
                      <td className={`num ${w === 2 ? 'win' : ''}`}>{repFmt(k, y)}</td>
                      <td>{w ? <><span className="pill ok">{w === 1 ? A.label : Bb.label}</span> <span className="note">{pct.toFixed(0)}% {lower ? <B en="lower" ta="குறைவு" /> : <B en="higher" ta="அதிகம்" />}</span></> : <span className="note">=</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty"><B en="Need at least two to compare." ta="ஒப்பிட இரண்டு வேண்டும்." /></div>}
      </section>

      <section className="panel">
        <h2><B en="Full table" ta="முழு டேபிள்" /> <button type="button" className="link" style={{ marginLeft: 'auto' }} onClick={() => setTable(!table)}>{table ? <B en="Hide" ta="மறை" /> : <B en="Show" ta="காட்டு" />}</button></h2>
        {table && (
          <div className="tblwrap">
            <table>
              <thead><tr>
                <th>#</th><th>{byOpt[1]}</th>
                {RP_SORT.map((o) => (
                  <th key={o[0]} className={`num ${o[0] === sort ? 'sorted' : ''}`}>
                    <button type="button" className="thbtn" onClick={() => pickSort(o[0])}>{o[1]}{o[0] === sort ? (dir === 'desc' ? ' ↓' : ' ↑') : ''}</button>
                    <span className="ta">{o[2]}</span>
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {G.map((g, i) => (
                  <tr key={g.k}>
                    <td className="sl">{i + 1}.</td>
                    <td>{by === 'vehicle' ? <span className="reg">{g.label}</span> : g.label}</td>
                    {RP_SORT.map((o) => <td key={o[0]} className={`num ${o[0] === sort ? 'sorted' : ''} ${o[0] === 'bal' && g.bal < 0 ? 'bad' : ''}`}>{repFmt(o[0], val(g, o[0]))}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
