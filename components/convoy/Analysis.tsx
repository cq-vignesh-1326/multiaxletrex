'use client'

// Reports · business analysis: how the business is doing per trip, per month or per truck.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { byNumber, calc, monthOf, type SheetCalc } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fmtDate, inr, monLbl, T, today } from '@/lib/convoy/format'
import type { Sheet } from '@/lib/convoy/types'
import { useBook } from './BookProvider'
import { B, Plate } from './ui'

type Mode = 'trip' | 'month' | 'truck'
type Period = 'month' | '3m' | '6m' | 'year' | 'all'
type SortK = 'name' | 'rent' | 'exp' | 'profit' | 'pct' | 'days' | 'perDay'

const PARTS: [k: string, en: string, ta: string, col: string, get: (r: SheetCalc) => number][] = [
  ['diesel', 'Diesel', 'டீசல்', '#E2445C', (r) => r.cat.diesel],
  ['toll', 'Toll', 'பாலம்', '#FDAB3D', (r) => r.cat.toll],
  ['bata', 'Bata', 'படி', '#9D50DD', (r) => r.bata + r.cleanerBata],
  ['comm', 'Commission', 'கமிஷன்', '#579BFC', (r) => r.comm],
  ['rto', 'RTO / PC / naka', 'ஆர்.டி.ஓ / பி.சி / நாக்கா', '#784BD1', (r) => r.cat.rto + r.cat.pc + r.cat.naka],
  ['lu', 'Loading / unloading', 'லோடிங் / அன்லோடிங்', '#66CCFF', (r) => r.loading + r.unloading],
  ['other', 'Other', 'இதர', '#A8A9B5', (r) => r.cat.other + r.cat.extra + r.cat.workshop],
]

interface Row { k: string; name: React.ReactNode; sub: string; sheetId?: string; rent: number; exp: number; profit: number; pct: number; days: number; perDay: number; km: number }

const startOf = (p: Period): string => {
  const d = new Date()
  const ym = (back: number) => { const t = new Date(d.getFullYear(), d.getMonth() - back, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-01` }
  return p === 'month' ? ym(0) : p === '3m' ? ym(2) : p === '6m' ? ym(5) : p === 'year' ? `${d.getFullYear()}-01-01` : ''
}
const pctCol = (p: number) => (p >= 20 ? 'ok' : p >= 10 ? 'warn' : 'bad')

export function Analysis() {
  const { book } = useBook()
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('trip')
  const [truck, setTruck] = useState('')
  const [period, setPeriod] = useState<Period>('all')
  const [sort, setSort] = useState<[SortK, boolean]>(['name', false])
  const regs = [...new Set(book.sheets.map((s) => s.vehicle).filter(Boolean))].sort()
  const from = startOf(period)

  // only sheets with rent count
  const list = book.sheets.filter((s) => !isEmptySheet(s) && (!truck || s.vehicle === truck) && (!from || (s.from || s.to || '') >= from) && calc(s).rent > 0)
  const R = list.map((s) => ({ s, r: calc(s) }))
  const sum = (f: (r: SheetCalc) => number) => R.reduce((a, x) => a + f(x.r), 0)
  const rent = sum((r) => r.rent), exp = sum((r) => r.expense), profit = rent - exp
  const days = sum((r) => r.days), km = sum((r) => r.km)
  const pct = rent ? (profit / rent) * 100 : 0
  const parts = PARTS.map(([k, en, ta, col, get]) => ({ k, en, ta, col, v: sum(get) })).filter((p) => p.v > 0)
  const top5 = [...parts].sort((a, b) => b.v - a.v).slice(0, 5)
  const per100 = (v: number) => (rent ? (v / rent) * 100 : 0)

  // ---------- compare rows ----------
  const groups: Record<string, { s: Sheet; r: SheetCalc }[]> = {}
  R.forEach((x) => {
    const k = mode === 'trip' ? x.s.id : mode === 'month' ? monthOf(x.s) : x.s.vehicle || '—'
    ;(groups[k] ||= []).push(x)
  })
  const rows: Row[] = Object.entries(groups).map(([k, xs]) => {
    const g = { rent: 0, exp: 0, days: 0, km: 0 }
    xs.forEach(({ r }) => { g.rent += r.rent; g.exp += r.expense; g.days += r.days; g.km += r.km })
    const p = g.rent - g.exp
    const s0 = xs[0].s
    const name = mode === 'trip' ? s0.no || s0.vehicle || '—' : mode === 'month' ? monLbl(k).split(' / ')[0] : k
    const sub = mode === 'trip' ? [s0.vehicle, s0.driver || '—'].filter(Boolean).join(' · ') : `${xs.length} ${xs.length > 1 ? 'trips' : 'trip'}`
    return { k, name, sub, sheetId: mode === 'trip' ? s0.id : undefined, rent: g.rent, exp: g.exp, profit: p, pct: g.rent ? (p / g.rent) * 100 : 0, days: g.days, perDay: g.days ? p / g.days : 0, km: g.km }
  })
  const [sk, desc] = sort
  const byName = (a: Row, b: Row) => {
    if (mode === 'trip') return byNumber(groups[a.k][0].s, groups[b.k][0].s)
    return a.k.localeCompare(b.k)
  }
  rows.sort((a, b) => (sk === 'name' ? byName(a, b) : (a[sk] as number) - (b[sk] as number)) * (desc ? -1 : 1))
  const head = (k: SortK, en: string, ta: string, num = true) => (
    <th className={num ? 'num' : ''} aria-sort={sk === k ? (desc ? 'descending' : 'ascending') : undefined}>
      <button type="button" className="th-sort" onClick={() => setSort([k, sk === k ? !desc : k !== 'name'])}>{en}{sk === k ? (desc ? ' ↓' : ' ↑') : ''}</button>
      <span className="ta">{ta}</span>
    </th>
  )
  const modeName: Record<Mode, [string, string]> = { trip: ['Compare trips', 'டிரிப் ஒப்பீடு'], month: ['Compare months', 'மாதம் ஒப்பீடு'], truck: ['Compare trucks', 'வண்டி ஒப்பீடு'] }

  return (
    <>
      <div className="rp-ctl">
        <div className="seg" role="group" aria-label="Group by">
          {([['trip', 'Per trip', 'டிரிப் வாரியாக'], ['month', 'Per month', 'மாதம் வாரியாக'], ['truck', 'Per truck', 'வண்டி வாரியாக']] as const).map(([k, en, ta]) => (
            <button type="button" key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => { setMode(k); setSort(['name', false]) }}><B en={en} ta={ta} /></button>
          ))}
        </div>
        <select value={truck} onChange={(e) => setTruck(e.target.value)} aria-label="Truck">
          <option value="">{T('All trucks', 'எல்லா வண்டியும்')}</option>
          {regs.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period">
          <option value="month">{T('This month', 'இந்த மாதம்')}</option>
          <option value="3m">{T('3 months', '3 மாதம்')}</option>
          <option value="6m">{T('6 months', '6 மாதம்')}</option>
          <option value="year">{T('This year', 'இந்த வருடம்')}</option>
          <option value="all">{T('All', 'எல்லாம்')}</option>
        </select>
      </div>

      {!R.length ? <div className="panel empty"><B en="No trip sheets with rent in this period." ta="இந்த காலத்தில் வாடகை உள்ள ஷீட் இல்லை." /></div> : <>
        <section className="kpis k5">
          <div className="kpi"><span className="kt"><B en="Rent" ta="வாடகை" /></span><span className="val c-green">{inr(rent)}</span><span className="note"><B en={`${R.length} trips · ${days} days`} ta="டிரிப் · நாள்" /></span></div>
          <div className="kpi"><span className="kt"><B en="Expense" ta="செலவு" /></span><span className="val c-red">{inr(exp)}</span><span className="note"><B en={`${Math.round(per100(exp))}% of rent`} ta="வாடகையில்" /></span></div>
          <div className="kpi"><span className="kt"><B en="Profit" ta="லாபம்" /></span><span className={`val ${profit < 0 ? 'bad' : 'c-blue'}`}>{inr(profit)}</span><span className="note"><B en="after trip expenses" ta="டிரிப் செலவுக்கு பின்" /></span></div>
          <div className="kpi"><span className="kt"><B en="Profit %" ta="லாபம் %" /></span><span className={`val ${pctCol(pct)}`}>{pct.toFixed(1)}%</span><span className="note"><B en={`₹${Math.round(pct)} per ₹100 rent`} ta="₹100 வாடகைக்கு" /></span></div>
          <div className="kpi"><span className="kt"><B en="Per day" ta="ஒரு நாளுக்கு" /></span><span className="val c-purple">{days ? inr(profit / days) : '—'}</span><span className="note"><B en={km ? `₹${(profit / km).toFixed(2)} per km` : 'no km'} ta="ஒரு கி.மீ-க்கு" /></span></div>
        </section>

        <section className="grid2">
          <div className="panel">
            <h2><B en="Where every ₹100 of rent went" ta="₹100 வாடகை எங்கே போனது" /></h2>
            <div className="r100">
              <div className="cbar big" role="img" aria-label="Rent split">
                {parts.map((p) => <span key={p.k} style={{ width: per100(p.v) + '%', background: p.col }} title={`${p.en} ₹${per100(p.v).toFixed(1)}`} />)}
                {profit > 0 && <span style={{ width: per100(profit) + '%', background: '#00C875' }} title={`Profit ₹${pct.toFixed(1)}`} />}
              </div>
              <ul className="legend">
                {parts.map((p) => <li key={p.k}><i style={{ background: p.col }} />{p.en} <b>{Math.round(per100(p.v))}</b></li>)}
                <li><i style={{ background: '#00C875' }} /><B en="Profit" ta="லாபம்" /> <b className={pctCol(pct)}>{pct.toFixed(1)}</b></li>
              </ul>
            </div>
          </div>
          <div className="panel">
            <h2><B en="Biggest expenses" ta="பெரிய செலவு" /></h2>
            <div className="bars">
              {top5.map((p) => (
                <div key={p.k} className="bigx">
                  <div className="bigx-t"><span><B en={p.en} ta={p.ta} /></span><b className="num">{inr(p.v)} · {Math.round(per100(p.v))}%</b></div>
                  <div className="track"><span style={{ width: (p.v / top5[0].v) * 100 + '%', background: p.col }} /></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel">
          <h2><B en={modeName[mode][0]} ta={modeName[mode][1]} /></h2>
          <div className="tblwrap">
            <table className="cmp-t">
              <thead><tr>
                {head('name', mode === 'trip' ? 'Trip' : mode === 'month' ? 'Month' : 'Truck', mode === 'trip' ? 'டிரிப்' : mode === 'month' ? 'மாதம்' : 'வண்டி', false)}
                {head('rent', 'Rent', 'வாடகை')}{head('exp', 'Expense', 'செலவு')}{head('profit', 'Profit', 'லாபம்')}
                {head('pct', 'Profit %', 'லாபம் %', false)}{head('days', 'Days', 'நாள்')}{head('perDay', 'Per day', 'ஒரு நாளுக்கு')}
              </tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.k}>
                  <td>
                    {x.sheetId ? <button type="button" className="link" onClick={() => router.push(`/dashboard/sheets/${x.sheetId}`)}><b>{x.name}</b></button>
                      : mode === 'truck' && x.k !== '—' ? <Plate reg={x.k} /> : <b>{x.name}</b>}
                    <div className="note">{x.sub}</div>
                  </td>
                  <td className="num">{inr(x.rent)}</td>
                  <td className="num">{inr(x.exp)}</td>
                  <td className={`num ${x.profit < 0 ? 'bad' : 'c-blue'}`}><b>{inr(x.profit)}</b></td>
                  <td><span className="pbar"><span className="track"><span className={`bg-${pctCol(x.pct)}`} style={{ width: Math.max(0, Math.min(100, x.pct * 2.5)) + '%' }} /></span><b className={pctCol(x.pct)}>{x.pct.toFixed(1)}%</b></span></td>
                  <td className="num">{x.days || '—'}</td>
                  <td className="num">{x.days ? inr(x.perDay) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="note" style={{ padding: '8px 16px 12px' }}><B en={`Only sheets with rent count · ${from ? fmtDate(from) + ' – ' + fmtDate(today()) : 'all dates'}. Profit % bar: green 20% and up, orange 10–20%, red below 10%.`} ta="வாடகை உள்ள ஷீட் மட்டும்" /></div>
        </section>
      </>}
    </>
  )
}
