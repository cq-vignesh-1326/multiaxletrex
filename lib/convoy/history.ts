// What changed on a trip sheet between two saves, in words: "Load 2 rent ₹1,60,000 → ₹1,65,640".
import { CATS } from './constants'
import { inr } from './format'

type Any = Record<string, unknown>

const FIELD: Record<string, string> = {
  no: 'Sheet no.', paperNo: 'Paper sheet no.', vehicle: 'Vehicle', driver: 'Driver', driver2: 'Driver 2', cleaner: 'Cleaner',
  from: 'From', to: 'To', startKm: 'Start km', endKm: 'End km', totalKm: 'Total km', commPct: 'Commission %', bataPct: 'Driver bata %',
  commBy: 'Commission paid by', loadBy: 'Loading paid by', unloadBy: 'Unloading paid by', cleanerBata: 'Cleaner bata', driverExtra: 'Extra to driver',
  settled: 'Driver settled', closed: 'Closed', date: 'date', party: 'party', goods: 'goods', ton: 'tons', perTon: '₹ per ton', rent: 'rent',
  loading: 'loading', unloading: 'unloading', amount: 'amount', note: 'remark', mode: 'way', desc: 'details', litres: 'litres', rate: 'rate', by: 'paid by',
}
const MONEY = new Set(['rent', 'amount', 'loading', 'unloading', 'cleanerBata', 'driverExtra', 'comm'])
const SKIP = new Set(['created', 'photos', 'rev', 'carriedTo', 'closedAt', 'settledAt', 'closedBy', 'no'])

function flat(o: unknown, pre: string, out: Record<string, string>) {
  if (Array.isArray(o)) { o.forEach((v, i) => flat(v, `${pre}${i}.`, out)); return }
  if (o && typeof o === 'object') {
    Object.entries(o as Any).forEach(([k, v]) => { if (!SKIP.has(k)) flat(v, `${pre}${k}.`, out) })
    return
  }
  const v = o == null ? '' : String(o)
  out[pre.slice(0, -1)] = v === 'false' ? '' : v
}

function label(path: string): string {
  const p = path.split('.')
  const f = (k: string) => FIELD[k] || k
  if (p[0] === 'loads') {
    if (p[2] === 'payments') return `Load ${+p[1] + 1} payment ${+p[3] + 1} ${f(p[4])}`
    return `Load ${+p[1] + 1} ${f(p[2])}`
  }
  if (p[0] === 'lines') {
    const c = CATS.find((x) => x.k === p[1])
    return `${c ? c.en : p[1]} ${+p[2] + 1} ${f(p[3])}`
  }
  if (p[0] === 'advances') return `Advance ${+p[1] + 1} ${f(p[2])}`
  if (p[0] === 'checks') return `Office check: ${p[1]}`
  return f(p[0])
}

const show = (path: string, v: string) => {
  if (v === '') return '—'
  if (v === 'true') return '✓'
  const last = path.split('.').pop()!
  return MONEY.has(last) && isFinite(+v) ? inr(+v) : v
}

export function sheetChanges(before: Any, after: Any) {
  const a: Record<string, string> = {}
  const b: Record<string, string> = {}
  flat(before, '', a)
  flat(after, '', b)
  const out: { path: string; label: string; from: string; to: string }[] = []
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach((k) => {
    const x = a[k] ?? ''
    const y = b[k] ?? ''
    if (x === y || k === 'id') return
    // typed numbers come back normalised ("1,200" → 1200); not a change
    if (x && y && isFinite(+x.replace(/,/g, '')) && +x.replace(/,/g, '') === +y.replace(/,/g, '')) return
    out.push({ path: k, label: label(k), from: show(k, x), to: show(k, y) })
  })
  return out
}
