// The owner's editable lists and details (Settings page). One document, id 'main'.
// Renamed heads and payment ways are written into the shared CATS / PMODES / OFFICE_CHECKS
// lists when the book loads or the settings change, so every screen shows the new names.
import { CATS, PMODES } from './constants'
import { OFFICE_CHECKS, DEFAULT_OFFICE_CHECKS } from './finish'
import type { Book, Item, Settings } from './types'

export const DEFAULT_BIZ_HEADS: Item[] = [
  { k: 'emi', en: 'EMI', ta: 'இஎம்ஐ' },
  { k: 'tax', en: 'Tax', ta: 'வரி' },
  { k: 'insurance', en: 'Insurance', ta: 'இன்சூரன்ஸ்' },
  { k: 'tyres', en: 'Tyres', ta: 'டயர்' },
  { k: 'maintenance', en: 'Maintenance', ta: 'மெயின்டனன்ஸ்' },
  { k: 'salary', en: 'Salary', ta: 'சம்பளம்' },
  { k: 'office', en: 'Office', ta: 'ஆபிஸ்' },
  { k: 'other', en: 'Other', ta: 'இதர' },
]
export const INCOME_HEADS: Item[] = [
  { k: 'other-in', en: 'Other income', ta: 'இதர வரவு' },
  { k: 'scrap', en: 'Scrap sold', ta: 'பழைய சாமான் விற்பனை' },
]

const CAT_DEFAULT = CATS.map((c) => ({ k: c.k, en: c.en, ta: c.ta }))
const PAY_DEFAULT = PMODES.map((m) => [...m] as typeof m)

export function defaultSettings(): Settings {
  return {
    id: 'main',
    officeChecks: DEFAULT_OFFICE_CHECKS.map((c) => ({ ...c })),
    catNames: {},
    payNames: {},
    bizHeads: DEFAULT_BIZ_HEADS.map((h) => ({ ...h })),
    banks: [],
    biz: { name: 'PalaniMurugan Transport', phone: '', address: '', gst: '' },
    remind: { papers: 30, party: 30, mileage: 10 },
  }
}

/** The settings document with every field filled. */
export function settingsOf(b: Pick<Book, 'settings'>): Settings {
  const d = defaultSettings()
  const s = b.settings.find((x) => x.id === 'main')
  if (!s) return d
  return {
    ...d, ...s,
    // the old "paper sheet" wording became "memo number" (17 Dec 2026)
    officeChecks: s.officeChecks?.length ? s.officeChecks.map((c) => (c.k === 'paper' && /paper (trip )?sheet/i.test(c.en) ? { ...d.officeChecks.find((x) => x.k === 'paper')! } : c)) : d.officeChecks,
    bizHeads: s.bizHeads?.length ? s.bizHeads : d.bizHeads,
    biz: { ...d.biz, ...(s.biz || {}) },
    remind: { ...d.remind, ...(s.remind || {}) },
    catNames: s.catNames || {},
    payNames: s.payNames || {},
    banks: s.banks || [],
  }
}

/** Write renamed heads, payment ways and Office check items into the shared lists. */
export function applySettings(st: Settings) {
  CATS.forEach((c, i) => {
    const n = st.catNames[c.k] || {}
    c.en = n.en?.trim() || CAT_DEFAULT[i].en
    c.ta = n.ta?.trim() || CAT_DEFAULT[i].ta
  })
  PMODES.forEach((m, i) => {
    const n = st.payNames[m[0]] || {}
    m[1] = n.en?.trim() || PAY_DEFAULT[i][1]
    m[2] = n.ta?.trim() || PAY_DEFAULT[i][2]
  })
  OFFICE_CHECKS.splice(0, OFFICE_CHECKS.length, ...st.officeChecks)
}

/** Short way names for cards and statements. */
export const wayShort = (mode: string) =>
  mode === 'account' ? 'Account' : mode === 'cheque' ? 'Cheque' : mode === 'gpay' ? 'GPay' : mode === 'driver' ? 'Driver cash' : mode
