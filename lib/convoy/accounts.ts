// Accounts: the business book. Trip profit comes in (one line per closed sheet), business costs go out.
import { calc } from './calc'
import { num } from './format'
import type { Book, Entry } from './types'

export interface DayLine {
  key: string
  date: string
  details: string
  sub: string
  head: string
  vehicle: string
  amtIn: number
  amtOut: number
  sheetId?: string
  entry?: Entry
  /** a monthly repeat of an earlier entry */
  repeat?: boolean
}

const lastDay = (ym: string) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()

/** Every line of one month (YYYY-MM), newest first. */
export function monthLines(book: Pick<Book, 'sheets' | 'entries'>, ym: string, headName: (k: string) => string): DayLine[] {
  const out: DayLine[] = []
  book.sheets.forEach((s) => {
    if (!s.closed || (s.closedAt || '').slice(0, 7) !== ym) return
    const r = calc(s)
    out.push({
      key: 's' + s.id, date: s.closedAt!, details: `Trip ${s.no || s.vehicle} closed`, sub: '', head: 'Trip profit', vehicle: s.vehicle,
      amtIn: Math.max(0, r.balance), amtOut: Math.max(0, -r.balance), sheetId: s.id,
    })
  })
  book.entries.forEach((e) => {
    const start = (e.date || '').slice(0, 7)
    if (!start) return
    let date = ''
    if (start === ym) date = e.date
    else if (e.repeat && start < ym && (!e.until || ym <= e.until)) date = `${ym}-${String(Math.min(+e.date.slice(8, 10), lastDay(ym))).padStart(2, '0')}`
    if (!date) return
    const a = num(e.amount)
    out.push({
      key: 'e' + e.id + date, date, details: e.note || headName(e.head), sub: [e.from, e.repeat ? 'repeats monthly' : ''].filter(Boolean).join(' · '),
      head: headName(e.head), vehicle: e.vehicle, amtIn: e.dir === 'in' ? a : 0, amtOut: e.dir === 'out' ? a : 0, entry: e, repeat: start !== ym,
    })
  })
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** Business costs tagged to a truck, by head, between two dates (repeats counted per month). */
export function truckCosts(book: Pick<Book, 'sheets' | 'entries'>, from: string, to: string) {
  const months: string[] = []
  const first = (from || book.entries.map((e) => e.date).filter(Boolean).sort()[0] || new Date().toISOString()).slice(0, 7)
  const last = (to || new Date().toISOString()).slice(0, 7)
  let y = +first.slice(0, 4)
  let m = +first.slice(5, 7)
  for (let ym = first; ym <= last && months.length < 240; ym = `${y}-${String(m).padStart(2, '0')}`) {
    months.push(ym)
    if (++m > 12) { m = 1; y++ }
  }
  const map: Record<string, Record<string, number>> = {}
  months.forEach((ym) => monthLines({ ...book, sheets: [] }, ym, (k) => k).forEach((l) => {
    if (!l.amtOut || (from && l.date < from) || (to && l.date > to)) return
    const v = (map[l.vehicle || ''] ||= {})
    v[l.entry!.head] = (v[l.entry!.head] || 0) + l.amtOut
  }))
  return map
}
