// Fleet care: truck papers, services, tyres, odometer and mileage. Pure functions.
import { calc } from './calc'
import { num, today } from './format'
import { truckSheets } from './smart'
import type { Paper, PaperKind, Service, Sheet } from './types'

export const PAPER_KINDS: [PaperKind, string, string][] = [
  ['insurance', 'Insurance', 'இன்சூரன்ஸ்'], ['fc', 'FC', 'எஃப்.சி'], ['permit', 'Permit', 'பர்மிட்'],
  ['tax', 'Road tax', 'ரோடு டாக்ஸ்'], ['pollution', 'Pollution', 'புகை சான்று'],
]

export const daysTo = (iso: string) => Math.round((Date.parse(iso) - Date.parse(today())) / 864e5)

export type PaperState = 'none' | 'ok' | 'soon' | 'expired'
export function paperState(until: string | undefined, soon = 30): PaperState {
  if (!until) return 'none'
  const d = daysTo(until)
  return d < 0 ? 'expired' : d <= soon ? 'soon' : 'ok'
}

export const paperOf = (papers: Paper[], reg: string, kind: PaperKind) => papers.find((p) => p.vehicle === reg && p.kind === kind)

/** Highest km on the truck's sheets (end km, else start km). */
export function odometer(reg: string, sheets: Sheet[]) {
  return truckSheets(reg, sheets).reduce((m, s) => Math.max(m, num(s.endKm), num(s.startKm)), 0)
}

/** km per litre over the truck's sheets that have both. */
export function avgMileage(reg: string, sheets: Sheet[]) {
  let km = 0
  let l = 0
  truckSheets(reg, sheets).forEach((s) => { const r = calc(s); if (r.km && r.litres) { km += r.km; l += r.litres } })
  return l ? km / l : 0
}

export interface ServiceDue { svc: Service; kmLeft: number | null; daysLeft: number | null; state: 'ok' | 'soon' | 'over' }
/** The latest service of each kind of work per truck, with how far it is from due. */
export function servicesDue(services: Service[], sheets: Sheet[]): ServiceDue[] {
  const latest = new Map<string, Service>()
  services.filter((s) => s.kind === 'service').forEach((s) => {
    const k = s.vehicle + '|' + s.work.trim().toLowerCase()
    const cur = latest.get(k)
    if (!cur || (s.date || '') > (cur.date || '')) latest.set(k, s)
  })
  return [...latest.values()].filter((s) => num(s.nextKm) || s.nextDate).map((svc) => {
    const kmLeft = num(svc.nextKm) ? num(svc.nextKm) - odometer(svc.vehicle, sheets) : null
    const daysLeft = svc.nextDate ? daysTo(svc.nextDate) : null
    const over = (kmLeft != null && kmLeft < 0) || (daysLeft != null && daysLeft < 0)
    const soon = (kmLeft != null && kmLeft <= 1500) || (daysLeft != null && daysLeft <= 7)
    return { svc, kmLeft, daysLeft, state: over ? 'over' : soon ? 'soon' : 'ok' } as ServiceDue
  }).sort((a, b) => (a.kmLeft ?? 1e9) - (b.kmLeft ?? 1e9))
}

/** km run on tyres since fitted. */
export const tyreKm = (t: Service, sheets: Sheet[]) => (num(t.km) ? Math.max(0, odometer(t.vehicle, sheets) - num(t.km)) : null)
