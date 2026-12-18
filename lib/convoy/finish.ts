// Finishing a trip sheet: the app's own checks, the office's ticks, sheet status and empty sheets. Pure functions.
import { calc, type SheetCalc } from './calc'
import { CATS } from './constants'
import { fmtDate, inr, nf, num } from './format'
import type { Sheet } from './types'

export type AppKey = 'rent' | 'settled' | 'amounts' | 'dates' | 'km'
export interface AppCheck {
  k: AppKey
  en: string
  ta: string
  ok: boolean
  /** short line under the title: what is done, or what is missing */
  detail: string[]
}

export function appChecks(s: Sheet, r: SheetCalc = calc(s)): AppCheck[] {
  const due: string[] = []
  s.loads.forEach((l, i) => {
    const left = num(l.rent) - (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
    if (num(l.rent) && left > 0) {
      const route = l.from || l.to ? ` (${l.from || '—'} → ${l.to || '—'})` : ''
      due.push(`Load ${i + 1}${route}: ${inr(left)} due / லோடு ${i + 1}: ${inr(left)} பெண்டிங்`)
    }
  })

  const has = (v: unknown) => v != null && String(v).trim() !== ''
  let blank = 0
  CATS.forEach((c) => (s.lines[c.k] || []).forEach((x) => { if ((has(x.desc) || num(x.litres)) && !num(x.amount)) blank++ }))
  ;(s.advances || []).forEach((a) => { if (has(a.note) && !num(a.amount)) blank++ })
  s.loads.forEach((l) => (l.payments || []).forEach((p) => { if (has(p.note) && !num(p.amount)) blank++ }))

  const sk = num(s.startKm)
  const ek = num(s.endKm)
  const kmBad = !!(sk && ek && ek < sk)

  return [
    { k: 'rent', en: 'All rent received', ta: 'எல்லா வாடகையும் வந்தாச்சு', ok: !due.length,
      detail: due.length ? due : [r.rent ? `${inr(r.rent)} received / வந்தாச்சு` : 'No rent on this sheet / வாடகை இல்லை'] },
    { k: 'settled', en: 'Driver account settled', ta: 'டிரைவர் கணக்கு செட்டில் ஆனது', ok: !!s.settled,
      detail: [s.settled ? 'Done / முடிந்தது' : r.settle > 0 ? `Pay driver ${inr(r.settle)} and settle / டிரைவருக்கு கொடுத்து செட்டில் செய்யவும்`
        : r.settle < 0 ? `Driver returns ${inr(-r.settle)}, then settle / டிரைவர் திருப்பி தந்த பின் செட்டில் செய்யவும்`
          : 'Mark the driver account settled / டிரைவர் கணக்கை செட்டில் செய்யவும்'] },
    { k: 'amounts', en: 'Every money line has an amount', ta: 'எல்லா வரியிலும் அமௌண்ட் உள்ளது', ok: !blank,
      detail: [blank ? `${blank} line${blank > 1 ? 's' : ''} with details but no amount / அமௌண்ட் இல்லாத வரி` : 'No blank amounts / காலி அமௌண்ட் இல்லை'] },
    { k: 'dates', en: 'Trip dates entered', ta: 'டிரிப் தேதி போட்டாச்சு', ok: !!(s.from && s.to),
      detail: [s.from && s.to ? `${fmtDate(s.from)} – ${fmtDate(s.to)}` : !s.from ? 'Start date missing / ஸ்டார்ட் தேதி இல்லை' : 'End date missing / எண்ட் தேதி இல்லை'] },
    { k: 'km', en: 'Km readings OK', ta: 'கி.மீ சரி', ok: !kmBad,
      detail: [kmBad ? `End km ${nf(ek)} is less than start ${nf(sk)} / எண்ட் கி.மீ குறைவு` : r.km ? `${nf(r.km)} km` : 'No km entered / கி.மீ போடவில்லை'] },
  ]
}

export const DEFAULT_OFFICE_CHECKS: { k: string; en: string; ta: string }[] = [
  { k: 'rentbill', en: 'Rent amounts match the party bills / LR', ta: 'வாடகை, பார்ட்டி பில் / LR-ஓடு சரி' },
  { k: 'diesel', en: 'Diesel entries match the pump bills / card statement', ta: 'டீசல், பங்க் பில் / கார்டு ஸ்டேட்மென்ட்டோடு சரி' },
  { k: 'toll', en: 'Toll matches the FASTag statement', ta: 'பாலம் (டோல்), FASTag ஸ்டேட்மென்ட்டோடு சரி' },
  { k: 'receipts', en: 'RTO, PC, checkpost and other receipts collected', ta: 'RTO, PC, நாக்கா ரசீது எல்லாம் வாங்கியாச்சு' },
  { k: 'driver', en: 'Driver agreed the account and money handed over', ta: 'டிரைவர் கணக்கை ஒத்துக்கிட்டார், பணம் கொடுத்தாச்சு' },
  { k: 'paper', en: 'Paper memo filed (memo number matches)', ta: 'மெமோ பேப்பர் ஃபைலில் வைத்தாச்சு' },
]
/** The Office check items in use; the owner can edit them in Settings (applySettings fills this list). */
export const OFFICE_CHECKS: { k: string; en: string; ta: string }[] = DEFAULT_OFFICE_CHECKS.map((c) => ({ ...c }))

export interface Progress { app: AppCheck[]; appDone: number; officeDone: number; complete: boolean }
export function progress(s: Sheet, r?: SheetCalc): Progress {
  const app = appChecks(s, r)
  const appDone = app.filter((c) => c.ok).length
  const officeDone = OFFICE_CHECKS.filter((c) => s.checks?.[c.k]).length
  return { app, appDone, officeDone, complete: appDone === app.length && officeDone === OFFICE_CHECKS.length }
}

/** Driver settled and all rent in, not yet closed. */
export const isReady = (s: Sheet, r: SheetCalc = calc(s)) => !s.closed && s.settled && !r.pending

/** Status label shown everywhere a sheet is listed. */
export type StatusKind = 'closed' | 'settled' | 'pay' | 'returns' | 'even'
export function statusOf(s: Sheet, r: SheetCalc = calc(s)): StatusKind {
  if (s.closed) return 'closed'
  if (s.settled) return 'settled'
  return r.settle > 0 ? 'pay' : r.settle < 0 ? 'returns' : 'even'
}

/** Nothing typed: no people, vehicle, km, load details, amounts, advances or payments; not settled or closed. */
export function isEmptySheet(s: Sheet): boolean {
  const has = (v: unknown) => v != null && String(v).trim() !== '' && v !== 0
  if (s.settled || s.closed) return false
  if ([s.vehicle, s.driver, s.driver2, s.cleaner, s.paperNo, s.startKm, s.endKm, s.totalKm, s.cleanerBata, s.driverExtra].some(has)) return false
  if (s.loads.some((l) => [l.from, l.to, l.goods, l.ton, l.perTon, l.rent, l.loading, l.unloading].some(has) || (l.payments || []).length)) return false
  if (CATS.some((c) => (s.lines[c.k] || []).some((x) => [x.desc, x.amount, x.litres].some(has)))) return false
  return !(s.advances || []).length
}
