// A driver's account across trips: each sheet's settle result and the ledger (salary, paid, returned).
// Positive = office owes the driver; negative = the driver owes the office.
import { calc } from './calc'
import { num } from './format'
import { LEDGER_TYPES } from './constants'
import type { Book, Sheet } from './types'

export interface DrvRow { date: string; what: string; sheet?: Sheet; amount: number; note: string; bal: number; open?: boolean }

export function driverAccount(name: string, book: Pick<Book, 'sheets' | 'ledger'>) {
  const rows: Omit<DrvRow, 'bal'>[] = []
  book.sheets.filter((s) => s.driver === name).forEach((s) => {
    const r = calc(s)
    const date = s.to || s.from || ''
    if (!s.settled) rows.push({ date, what: r.settle >= 0 ? 'Pay driver (not settled)' : 'Driver returns (not settled)', sheet: s, amount: r.settle, note: '', open: true })
    else if (s.carriedTo) rows.push({ date, what: 'Carried to next sheet', sheet: s, amount: 0, note: `${r.settle >= 0 ? '+' : '−'}₹${Math.abs(Math.round(r.settle)).toLocaleString('en-IN')} moved` })
    else rows.push({ date: s.settledAt || date, what: r.settle > 0 ? 'Paid at settle' : r.settle < 0 ? 'Returned at settle' : 'Settled even', sheet: s, amount: 0, note: r.settle ? `₹${Math.abs(Math.round(r.settle)).toLocaleString('en-IN')}` : '' })
  })
  book.ledger.filter((e) => e.driver === name).forEach((e) => {
    const a = num(e.amount)
    const amount = e.type === 'paid' ? -a : a
    rows.push({ date: e.date, what: LEDGER_TYPES[e.type]?.[0] || e.type, amount, note: e.note })
  })
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''))
  let bal = 0
  const out: DrvRow[] = rows.map((r) => { bal += r.amount; return { ...r, bal } })
  return { rows: out, balance: bal, trips: book.sheets.filter((s) => s.driver === name || s.driver2 === name).length }
}

/** Earlier sheets of this driver whose account is still open (not settled), for "carry it here". */
export const openFor = (name: string, except: Sheet, sheets: Sheet[]) =>
  sheets.filter((s) => s.id !== except.id && s.driver === name && !s.settled && !s.closed && calc(s).settle !== 0 && (s.to || s.from || '') <= (except.from || '9999'))
