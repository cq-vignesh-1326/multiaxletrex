// Accounts: the business book. Trip profit comes in (one line per closed sheet), business costs go out.
// Owner money in / taken out is kept apart: it never changes profit, only "money in business".
import { calc } from './calc'
import { num } from './format'
import type { Book, Entry } from './types'

export type LineKind = 'trip' | 'in' | 'out' | 'own-in' | 'own-out' | 'adj'

export interface DayLine {
  key: string
  date: string
  details: string
  sub: string
  head: string
  vehicle: string
  amtIn: number
  amtOut: number
  /** owner money put in (+) or taken out; not income or expense */
  ownIn: number
  ownOut: number
  kind: LineKind
  sheetId?: string
  entry?: Entry
  /** a monthly repeat of an earlier entry */
  repeat?: boolean
}

export const ADJUST = 'adjust'
const lastDay = (ym: string) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()
export const shiftYm = (ym: string, d: number) => { const t = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}` }

/** Every line of one month (YYYY-MM), newest first. truck: only that truck's trip profits and its own entries. */
export function monthLines(book: Pick<Book, 'sheets' | 'entries'>, ym: string, headName: (k: string) => string, truck = ''): DayLine[] {
  const out: DayLine[] = []
  book.sheets.forEach((s) => {
    if (!s.closed || (s.closedAt || '').slice(0, 7) !== ym || (truck && s.vehicle !== truck)) return
    const r = calc(s)
    out.push({
      key: 's' + s.id, date: s.closedAt!, details: `Trip ${s.no || s.vehicle} closed`, sub: '', head: 'Trip profit', vehicle: s.vehicle,
      amtIn: Math.max(0, r.balance), amtOut: Math.max(0, -r.balance), ownIn: 0, ownOut: 0, kind: 'trip', sheetId: s.id,
    })
  })
  book.entries.forEach((e) => {
    const start = (e.date || '').slice(0, 7)
    if (!start || (truck && e.vehicle !== truck)) return
    let date = ''
    if (start === ym) date = e.date
    else if (e.repeat && start < ym && (!e.until || ym <= e.until)) date = `${ym}-${String(Math.min(+e.date.slice(8, 10), lastDay(ym))).padStart(2, '0')}`
    if (!date) return
    const a = num(e.amount)
    const own = e.dir === 'own-in' || e.dir === 'own-out'
    const kind: LineKind = own ? e.dir as LineKind : e.head === ADJUST ? 'adj' : e.dir as LineKind
    out.push({
      key: 'e' + e.id + date, date, details: e.note || headName(e.head), sub: [e.from, e.repeat ? 'repeats monthly' : ''].filter(Boolean).join(' · '),
      head: own ? (e.dir === 'own-in' ? 'Owner money in' : 'Owner took out') : e.head === ADJUST ? (e.dir === 'in' ? 'Adjustment +' : 'Adjustment −') : headName(e.head),
      vehicle: e.vehicle, amtIn: e.dir === 'in' ? a : 0, amtOut: e.dir === 'out' ? a : 0,
      ownIn: e.dir === 'own-in' ? a : 0, ownOut: e.dir === 'own-out' ? a : 0, kind, entry: e, repeat: start !== ym,
    })
  })
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

export interface Totals { income: number; trip: number; trips: number; other: number; expense: number; net: number; ownIn: number; ownOut: number; inBiz: number }
export function totalsOf(lines: DayLine[]): Totals {
  const t = { income: 0, trip: 0, trips: 0, other: 0, expense: 0, net: 0, ownIn: 0, ownOut: 0, inBiz: 0 }
  lines.forEach((l) => {
    t.income += l.amtIn; t.expense += l.amtOut; t.ownIn += l.ownIn; t.ownOut += l.ownOut
    if (l.kind === 'trip') { t.trip += l.amtIn - l.amtOut; t.trips++ } else t.other += l.amtIn
  })
  t.net = t.income - t.expense
  t.inBiz = t.net + t.ownIn - t.ownOut
  return t
}

/** First month with anything in the book (closed sheet or entry). */
export function firstMonth(book: Pick<Book, 'sheets' | 'entries'>, fallback: string) {
  const ds = [...book.sheets.filter((s) => s.closed && s.closedAt).map((s) => s.closedAt!), ...book.entries.map((e) => e.date)].filter(Boolean).sort()
  return ds[0]?.slice(0, 7) || fallback
}

/** Till date: every month from the first one up to `last`, for one truck or all. */
export function tillDate(book: Pick<Book, 'sheets' | 'entries'>, last: string, headName: (k: string) => string, truck = '') {
  const first = firstMonth(book, last)
  const lines: DayLine[] = []
  for (let ym = first, i = 0; ym <= last && i < 600; ym = shiftYm(ym, 1), i++) lines.push(...monthLines(book, ym, headName, truck))
  return { first, t: totalsOf(lines) }
}

/** Business costs tagged to a truck, by head, between two dates (repeats counted per month). */
export function truckCosts(book: Pick<Book, 'sheets' | 'entries'>, from: string, to: string) {
  const months: string[] = []
  const first = (from || book.entries.map((e) => e.date).filter(Boolean).sort()[0] || new Date().toISOString()).slice(0, 7)
  const last = (to || new Date().toISOString()).slice(0, 7)
  for (let ym = first; ym <= last && months.length < 240; ym = shiftYm(ym, 1)) months.push(ym)
  const map: Record<string, Record<string, number>> = {}
  months.forEach((ym) => monthLines({ ...book, sheets: [] }, ym, (k) => k).forEach((l) => {
    if (!l.amtOut || (from && l.date < from) || (to && l.date > to)) return
    const v = (map[l.vehicle || ''] ||= {})
    v[l.entry!.head] = (v[l.entry!.head] || 0) + l.amtOut
  }))
  return map
}

/** Month by month for the Owner tab, oldest first: profit / loss, put in, took out and running owner total. Only months with something. */
export function ownerMonths(book: Pick<Book, 'sheets' | 'entries'>, last: string, headName: (k: string) => string, truck = '') {
  const out: { ym: string; net: number; ownIn: number; ownOut: number; total: number }[] = []
  let run = 0
  for (let ym = firstMonth(book, last), i = 0; ym <= last && i < 600; ym = shiftYm(ym, 1), i++) {
    const ls = monthLines(book, ym, headName, truck)
    if (!ls.length) continue
    const t = totalsOf(ls)
    run += t.ownIn - t.ownOut
    out.push({ ym, net: t.net, ownIn: t.ownIn, ownOut: t.ownOut, total: run })
  }
  return out
}
