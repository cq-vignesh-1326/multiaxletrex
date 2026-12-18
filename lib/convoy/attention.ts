// Overview → Needs attention: papers, licences, party rent, sheets ready to close, mileage,
// service and the trip-sheet checks. Most urgent first; 3 or more of one kind become one line.
import { inr, num } from './format'
import { daysTo, PAPER_KINDS, paperState, servicesDue } from './fleet'
import { parties } from './parties'
import { settingsOf } from './settings'
import { warnings } from './smart'
import type { Book } from './types'

export type Lvl = 'red' | 'orange' | 'blue'
export interface Attn {
  kind: string
  lvl: Lvl
  en: string
  ta: string
  sub: string
  href: string
  /** days late / overdue, for ordering */
  days: number
}

const dm = (iso: string) => iso.split('-').reverse().join('/')

export function attention(book: Book): Attn[] {
  const st = settingsOf(book)
  const out: Attn[] = []

  // papers
  book.vehicles.forEach((v) => PAPER_KINDS.forEach(([k, en, ta]) => {
    const p = book.papers.find((x) => x.vehicle === v.reg && x.kind === k)
    const state = paperState(p?.until, st.remind.papers)
    if (!p || (state !== 'expired' && state !== 'soon')) return
    const d = daysTo(p.until)
    out.push(state === 'expired'
      ? { kind: 'paper', lvl: 'red', en: `${en} expired`, ta: `${ta} முடிந்தது`, sub: `${v.reg} · ${dm(p.until)}`, href: '/dashboard/fleet', days: -d }
      : { kind: 'paper', lvl: 'orange', en: `${en} ends in ${d} day${d === 1 ? '' : 's'}`, ta: `${ta} ${d} நாளில் முடியும்`, sub: `${v.reg} · ${dm(p.until)}`, href: '/dashboard/fleet', days: -d })
  }))

  // driving licences (60 days)
  book.people.forEach((p) => {
    if (!p.licence) return
    const d = daysTo(p.licence)
    if (d > 60) return
    out.push({ kind: 'licence', lvl: d < 0 ? 'red' : 'orange', en: d < 0 ? `${p.name}: licence expired` : `${p.name}: licence ends in ${d} days`, ta: 'லைசென்ஸ்',
      sub: dm(p.licence), href: `/dashboard/masters?driver=${encodeURIComponent(p.name)}`, days: -d })
  })

  // party rent pending
  parties(book).forEach((a) => {
    if (!a.due || a.oldest < st.remind.party) return
    const n = a.loads.filter((l) => l.due).length
    out.push({ kind: 'party', lvl: 'orange', en: `${a.name} owes ${inr(a.due)}`, ta: 'பார்ட்டி பெண்டிங்', sub: `${a.oldest} days · ${n} load${n > 1 ? 's' : ''}`,
      href: `/dashboard/parties/${encodeURIComponent(a.key)}`, days: a.oldest })
  })

  // service due
  servicesDue(book.services, book.sheets).forEach((x) => {
    if (x.state === 'ok') return
    const bits = [x.kmLeft != null ? (x.kmLeft < 0 ? `overdue ${(-x.kmLeft).toLocaleString('en-IN')} km` : `in ${x.kmLeft.toLocaleString('en-IN')} km`) : '', x.daysLeft != null ? (x.daysLeft < 0 ? `${-x.daysLeft} days late` : `in ${x.daysLeft} days`) : '']
    out.push({ kind: 'service', lvl: x.state === 'over' ? 'red' : 'orange', en: `${x.svc.vehicle}: ${x.svc.work || 'service'} due`, ta: 'சர்வீஸ்', sub: bits.filter(Boolean).join(' · '), href: '/dashboard/fleet', days: -(x.daysLeft ?? 0) })
  })

  // trip-sheet checks (mileage, ready to close, km, rent, diesel twice, driver account)
  // rent on loads with a party name is already in the party line above
  const unnamedDue = (id: string) => book.sheets.find((x) => x.id === id)?.loads.some((l) => !l.party?.trim() && num(l.rent) > (l.payments || []).reduce((a, p) => a + num(p.amount), 0))
  warnings(book.sheets, st.remind.mileage).forEach((w) => {
    if (w.kind === 'rent' && !unnamedDue(w.sheetId)) return
    out.push({ kind: w.kind, lvl: w.lvl, en: w.en, ta: w.ta, sub: `${w.vehicle || '—'} ${w.no} · ${w.detail}`, href: `/dashboard/sheets/${w.sheetId}`, days: w.days })
  })

  const rank = { red: 0, orange: 1, blue: 2 }
  return out.sort((a, b) => rank[a.lvl] - rank[b.lvl] || b.days - a.days)
}

const GROUP: Record<string, (n: number, list: Attn[]) => Omit<Attn, 'kind' | 'days' | 'lvl'>> = {
  paper: (n) => ({ en: `${n} truck papers expiring or expired`, ta: `${n} பேப்பர் முடிகிறது`, sub: 'Open Fleet care', href: '/dashboard/fleet' }),
  licence: (n) => ({ en: `${n} driving licences ending`, ta: 'லைசென்ஸ் முடிகிறது', sub: 'Open Drivers & vehicles', href: '/dashboard/masters' }),
  party: (n, l) => ({ en: `${n} parties owe rent`, ta: `${n} பார்ட்டி பெண்டிங்`, sub: `oldest ${Math.max(...l.map((x) => x.days))} days`, href: '/dashboard/parties' }),
  service: (n) => ({ en: `${n} services due`, ta: 'சர்வீஸ்', sub: 'Open Fleet care', href: '/dashboard/fleet' }),
  ready: (n) => ({ en: `${n} sheets ready to close`, ta: `${n} ஷீட் க்ளோஸ் ரெடி`, sub: 'Driver settled, all rent in', href: '/dashboard/sheets?st=ready' }),
  driver: (n, l) => ({ en: `${n} driver accounts not settled`, ta: 'டிரைவர் கணக்குகள் முடியவில்லை', sub: `oldest ${Math.max(...l.map((x) => x.days))} days`, href: '/dashboard/sheets?st=open' }),
  mileage: (n) => ({ en: `Mileage dropped on ${n} sheets`, ta: 'மைலேஜ் குறைவு', sub: 'Check the diesel entries', href: '/dashboard/reports?tab=diesel' }),
}

/** 3 or more of one kind become one line (in the place of the first of them). */
export function grouped(list: Attn[]): (Attn & { n?: number })[] {
  const by: Record<string, Attn[]> = {}
  list.forEach((a) => (by[a.kind] ||= []).push(a))
  const done = new Set<string>()
  const out: (Attn & { n?: number })[] = []
  list.forEach((a) => {
    const g = by[a.kind]
    if (g.length < 3) { out.push(a); return }
    if (done.has(a.kind)) return
    done.add(a.kind)
    const lvl = g.some((x) => x.lvl === 'red') ? 'red' : g[0].lvl
    const head = GROUP[a.kind]?.(g.length, g) || { en: `${g.length} × ${a.en}`, ta: a.ta, sub: 'Open Trip sheets', href: '/dashboard/sheets' }
    out.push({ ...a, ...head, lvl, n: g.length })
  })
  return out
}
