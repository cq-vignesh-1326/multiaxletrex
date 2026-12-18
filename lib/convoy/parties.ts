// Party (customer) accounts, built from the Party name on each load. Pure functions.
import { calc } from './calc'
import { num } from './format'
import { daysSince } from './smart'
import type { Book, Load, Party, Payment, Sheet } from './types'

export interface PartyLoad {
  sheet: Sheet
  i: number
  load: Load
  date: string
  rent: number
  got: number
  due: number
  /** days since the load date while rent is due */
  days: number
  /** days from load date to the payment that completed it (paid loads with dates) */
  paidIn: number | null
}

export interface PartyAcc {
  key: string
  name: string
  rec?: Party
  loads: PartyLoad[]
  rent: number
  got: number
  due: number
  /** oldest due, days */
  oldest: number
  /** usual days to pay */
  usual: number | null
  ways: Set<string>
  since: string
}

export const partyKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export function partyLoads(sheets: Sheet[]): PartyLoad[] {
  const out: PartyLoad[] = []
  sheets.forEach((s) => s.loads.forEach((l, i) => {
    if (!l.party?.trim()) return
    const rent = num(l.rent)
    const pays = l.payments || []
    const got = pays.reduce((a, p) => a + num(p.amount), 0)
    const due = Math.max(0, rent - got)
    const date = l.date || s.from || s.to || ''
    let paidIn: number | null = null
    if (rent && !due && date) {
      const last = pays.map((p) => p.date).filter(Boolean).sort().pop()
      if (last) paidIn = Math.max(0, Math.round((Date.parse(last) - Date.parse(date)) / 864e5))
    }
    out.push({ sheet: s, i, load: l, date, rent, got, due, days: due && date ? Math.max(0, daysSince(date)) : 0, paidIn })
  }))
  return out
}

export function parties(book: Pick<Book, 'sheets' | 'parties'>): PartyAcc[] {
  const map = new Map<string, PartyAcc>()
  const get = (name: string) => {
    const key = partyKey(name)
    let a = map.get(key)
    if (!a) {
      a = { key, name: name.trim(), loads: [], rent: 0, got: 0, due: 0, oldest: 0, usual: null, ways: new Set(), since: '' }
      map.set(key, a)
    }
    return a
  }
  book.parties.forEach((p) => { if (p.name.trim()) { const a = get(p.name); a.rec = p; a.name = p.name.trim() } })
  partyLoads(book.sheets).forEach((pl) => {
    const a = get(pl.load.party!)
    a.loads.push(pl)
    a.rent += pl.rent; a.got += pl.got; a.due += pl.due
    if (pl.due) a.oldest = Math.max(a.oldest, pl.days)
    ;(pl.load.payments || []).forEach((p: Payment) => { if (num(p.amount)) a.ways.add(p.mode) })
    if (pl.date && (!a.since || pl.date < a.since)) a.since = pl.date
  })
  map.forEach((a) => {
    const d = a.loads.map((l) => l.paidIn).filter((x): x is number => x != null)
    a.usual = d.length ? Math.round(d.reduce((x, y) => x + y, 0) / d.length) : null
    a.loads.sort((x, y) => y.date.localeCompare(x.date))
  })
  return [...map.values()].sort((x, y) => y.due - x.due || y.rent - x.rent || x.name.localeCompare(y.name))
}

/** Party statement for WhatsApp. */
export function statementText(a: PartyAcc, inr: (n: number) => string, fmt: (d: string) => string) {
  const X = [`*${a.name}* · rent statement / வாடகை கணக்கு`, '']
  a.loads.forEach((l) => {
    X.push(`${fmt(l.date)} · ${l.sheet.no || l.sheet.vehicle} · ${l.load.from || '—'} → ${l.load.to || '—'} · rent ${inr(l.rent)} · received ${inr(l.got)}${l.due ? ` · *due ${inr(l.due)}*` : ' · paid'}`)
  })
  X.push('', `Total rent / மொத்த வாடகை: ${inr(a.rent)}`, `Received / வந்தது: ${inr(a.got)}`, `*Pending / பெண்டிங்: ${inr(a.due)}*`)
  return X.join('\n')
}

/** Total rent still due on a sheet's loads for one party (used to pick a load for a payment). */
export const sheetBalance = (s: Sheet) => calc(s).balance
