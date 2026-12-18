'use client'

// The two pop-up cards that explain a number on a trip sheet:
// Rent received (per load, or all loads on the Total row) and Rent collected by driver.
import { drvCollections } from '@/lib/convoy/calc'
import { fmtD, fmtDate, inr, num } from '@/lib/convoy/format'
import { wayShort } from '@/lib/convoy/settings'
import type { Payment, Sheet } from '@/lib/convoy/types'
import { B, Pop } from './ui'

const dm = fmtD
const MAX = 6

interface PLine { p: Payment; i: number }

function Lines({ list, tag, route, s }: { list: PLine[]; tag?: boolean; route?: boolean; s: Sheet }) {
  const shown = list.slice(0, MAX)
  return (
    <ul className="pc-l">
      {shown.map(({ p, i }, k) => {
        const l = s.loads[i]
        return (
          <li key={k}>
            <span className="pc-d">{dm(p.date)}</span>
            {tag && <span className="pc-tag">L{i + 1}</span>}
            <span className="pc-w">
              {route ? <>{l.from || '—'} → {l.to || '—'}</> : wayShort(p.mode)}
              {p.note && <i> ({p.note})</i>}
            </span>
            <b className="num">{inr(num(p.amount))}</b>
          </li>
        )
      })}
      {list.length > MAX && <li className="pc-more">+{list.length - MAX} <B en="more" ta="மேலும்" /></li>}
    </ul>
  )
}

/** Rent received for one load (index) or every load (all). */
export function RentCard({ s, load }: { s: Sheet; load: number | 'all' }) {
  const idx = load === 'all' ? s.loads.map((_, i) => i) : [load]
  const list: PLine[] = idx.flatMap((i) => (s.loads[i].payments || []).filter((p) => num(p.amount)).map((p) => ({ p, i })))
  const got = list.reduce((a, x) => a + num(x.p.amount), 0)
  const rent = idx.reduce((a, i) => a + num(s.loads[i].rent), 0)
  const left = rent - got
  const ways: Record<string, number> = {}
  list.forEach(({ p }) => { ways[p.mode] = (ways[p.mode] || 0) + num(p.amount) })
  return (
    <div className="pcard">
      <div className="pc-h">
        <span><b><B en="Received" ta="வந்தது" /></b><span className="note">{load === 'all' ? <B en="All loads" ta="எல்லா லோடும்" /> : <B en={`Load ${load + 1}`} ta={`லோடு ${load + 1}`} />}</span></span>
        <b className="pc-big c-green">{inr(got)}</b>
      </div>
      {list.length ? <Lines list={list} tag={load === 'all'} s={s} /> : <div className="note"><B en="No payment entered yet" ta="இன்னும் பணம் வரவில்லை" /></div>}
      {load === 'all' && Object.keys(ways).length > 1 && (
        <div className="pc-ways note">{Object.entries(ways).map(([m, v]) => `${wayShort(m)} ${inr(v)}`).join(' · ')}</div>
      )}
      <div className="pc-f">
        <span className="note"><B en={`Rent ${inr(rent)}`} ta="வாடகை" /></span>
        {left === 0 ? <b className="ok">✓ <B en="Full" ta="முழுசா வந்தாச்சு" /></b>
          : left > 0 ? <b className="warn"><B en={`Due ${inr(left)}`} ta="பெண்டிங்" /></b>
            : <b className="c-blue"><B en={`Extra ${inr(-left)}`} ta="கூடுதல்" /></b>}
      </div>
    </div>
  )
}

/** Rent the driver collected (counted as his advance). */
export function DriverCard({ s }: { s: Sheet }) {
  const list: PLine[] = s.loads.flatMap((l, i) => (l.payments || []).filter((p) => p.mode === 'driver' && num(p.amount)).map((p) => ({ p, i })))
  const tot = list.reduce((a, x) => a + num(x.p.amount), 0)
  return (
    <div className="pcard drv">
      <div className="pc-h">
        <b><B en="Driver collected" ta="டிரைவர் வாடகை வாங்கியது" /></b>
        <b className="pc-big c-purple">{inr(tot)}</b>
      </div>
      <Lines list={list} tag route s={s} />
      <div className="pc-f"><span className="note"><B en="Counted as driver advance" ta="டிரைவர் அட்வான்ஸில் சேரும்" /></span></div>
    </div>
  )
}

/** The green received amount with its card. */
export function RentPop({ s, load, children }: { s: Sheet; load: number | 'all'; children: React.ReactNode }) {
  return <Pop label={load === 'all' ? 'Rent received, all loads' : `Rent received, load ${+load + 1}`} trigger={children} className="pop-rent"><RentCard s={s} load={load} /></Pop>
}

/** A "rent he collected" amount with its card; plain text when nothing was collected. */
export function DriverPop({ s, children }: { s: Sheet; children: React.ReactNode }) {
  const any = s.loads.some((l) => (l.payments || []).some((p) => p.mode === 'driver' && num(p.amount)))
  if (!any) return <>{children}</>
  return <Pop label="Rent collected by driver" trigger={children} className="pop-drv"><DriverCard s={s} /></Pop>
}

/** Orange "Returns" (driver owes), purple "To pay" (office owes), ✓ Clear. */
export const BalChip = ({ v }: { v: number }) =>
  Math.round(v) === 0 ? <span className="pill settled">✓ <B en="Clear" ta="சரி" /></span>
    : v < 0 ? <span className="pill warn"><B en={`Returns ${inr(-v)}`} ta="திருப்பி தரணும்" /></span>
      : <span className="pill purple"><B en={`To pay ${inr(v)}`} ta="கொடுக்கணும்" /></span>

/** Rent the driver collected, one small grey line per payment: "Load 1 · Salem → Punjab · 16/05/2026  RENT  ₹28,000". */
export function CollectLines({ s }: { s: Sheet }) {
  const list = drvCollections(s)
  if (!list.length) return null
  return (
    <ul className="clines">
      {list.map((c, i) => (
        <li key={i}>
          <span className="cl-w">Load {c.load} · {c.route}{c.date ? ' · ' + fmtDate(c.date) : ''}</span>
          <span className={`tag ${c.comm ? 'comm' : 'rent'}`}>{c.comm ? 'COMM' : 'RENT'}</span>
          <span className="num">{inr(c.amount)}</span>
        </li>
      ))}
    </ul>
  )
}
