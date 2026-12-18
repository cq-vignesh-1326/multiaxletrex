import { z } from 'zod'
import { CAT_KEYS } from './convoy/constants'

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const SetupSchema = z.object({
  company_name: z.string().trim().min(1).max(120),
  full_name: z.string().trim().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(8),
})

export const ROLES = ['owner', 'staff', 'viewer'] as const
export const CreateUserSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['staff', 'viewer']).default('staff'),
})
export const UpdateUserSchema = z.object({
  role: z.enum(['staff', 'viewer']).optional(),
  is_active: z.boolean().optional(),
})

// ---------- book documents ----------
// Inputs arrive as typed text ('', '1,200', 35.5); store number | null.
const numish = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v == null || v === '') return null
    const n = typeof v === 'number' ? v : parseFloat(v.replace(/,/g, ''))
    return isFinite(n) ? n : null
  })
const str = (max = 300) => z.preprocess((v) => (v == null ? '' : String(v)), z.string().max(max))
const paidBy = z.enum(['driver', 'office']).catch('driver')
const id = z.string().min(1).max(40)
const photos = z.array(z.string().max(40)).max(10).optional()
const item = z.object({ k: str(30), en: str(120), ta: str(120) })

const PaymentSchema = z.object({ date: str(10), mode: z.enum(['account', 'cheque', 'gpay', 'driver']).catch('account'), amount: numish, note: str(), photos })
const LoadSchema = z.object({
  date: str(10), from: str(), to: str(), party: str(120), goods: str(), ton: numish, perTon: numish, rent: numish, comm: numish,
  loading: numish, unloading: numish, payments: z.array(PaymentSchema).max(100).default([]),
})
const LineSchema = z.object({ date: str(10), desc: str(), amount: numish, by: paidBy, litres: numish, rate: numish, photos })
const AdvanceSchema = z.object({ date: str(10), mode: str(40), amount: numish, note: str() })

export const SheetDocSchema = z.object({
  id,
  no: str(40), paperNo: str(40), vehicle: str(40), driver: str(120), driver2: str(120), cleaner: str(120),
  from: str(10), to: str(10),
  startKm: numish, endKm: numish, totalKm: numish, commPct: numish, bataPct: numish,
  loads: z.array(LoadSchema).max(100),
  commBy: paidBy, loadBy: paidBy, unloadBy: paidBy,
  lines: z.object(Object.fromEntries(CAT_KEYS.map((k) => [k, z.array(LineSchema).max(300).default([])])) as Record<(typeof CAT_KEYS)[number], z.ZodDefault<z.ZodArray<typeof LineSchema>>>),
  cleanerBata: numish, driverExtra: numish,
  advances: z.array(AdvanceSchema).max(200).default([]),
  settled: z.boolean().catch(false),
  settledAt: str(10),
  carriedTo: str(40),
  closed: z.boolean().catch(false),
  closedAt: str(10),
  closedBy: str(120),
  checks: z.record(z.string().max(20), z.boolean()).refine((o) => Object.keys(o).length <= 20).catch({}),
  created: z.number().optional(),
})

export const PersonDocSchema = z.object({ id, name: str(120).pipe(z.string().min(1)), role: z.enum(['driver', 'cleaner']).catch('driver'), phone: str(30), licence: str(10) })
export const VehicleDocSchema = z.object({ id, reg: str(40).pipe(z.string().min(1)), model: str(120) })
export const LedgerDocSchema = z.object({
  id, date: str(10), driver: str(120), type: z.enum(['salary', 'paid', 'returned', 'adj']), amount: numish, note: str(),
})

export const PartyDocSchema = z.object({ id, name: str(120).pipe(z.string().min(1)), place: str(120), phone: str(30), gst: str(30) })
export const PaperDocSchema = z.object({
  id, vehicle: str(40), kind: z.enum(['insurance', 'fc', 'permit', 'tax', 'pollution']), until: str(10), photos,
})
export const ServiceDocSchema = z.object({
  id, kind: z.enum(['service', 'tyre']).catch('service'), vehicle: str(40), date: str(10), work: str(200), km: numish, nextKm: numish, nextDate: str(10), note: str(),
})
export const EntryDocSchema = z.object({
  id, date: str(10), dir: z.enum(['in', 'out', 'own-in', 'own-out']), head: str(60), amount: numish, from: str(60), vehicle: str(40), note: str(),
  repeat: z.boolean().optional(), until: str(7), photos,
})
const names = z.record(z.string().max(20), z.object({ en: str(120).optional(), ta: str(120).optional(), hide: z.boolean().optional() })).catch({})
export const SettingsDocSchema = z.object({
  id: z.literal('main'),
  officeChecks: z.array(item).max(15), bizHeads: z.array(item).max(40), banks: z.array(str(60)).max(20),
  catNames: names, payNames: names,
  biz: z.object({ name: str(120), phone: str(60), address: str(300), gst: str(30) }),
  remind: z.object({ papers: numish, party: numish, mileage: numish }),
})

export const DOC_SCHEMAS = {
  sheets: SheetDocSchema,
  people: PersonDocSchema,
  vehicles: VehicleDocSchema,
  ledger: LedgerDocSchema,
  parties: PartyDocSchema,
  papers: PaperDocSchema,
  services: ServiceDocSchema,
  entries: EntryDocSchema,
  settings: SettingsDocSchema,
} as const

const col = z.enum(['sheets', 'ledger', 'people', 'vehicles', 'parties', 'papers', 'services', 'entries', 'settings'])
export const SyncSchema = z.object({
  /** base: the rev this change was made on (0 for a new record) */
  upserts: z.array(z.object({ col, doc: z.record(z.unknown()), base: z.number().int().min(0).default(0) })).max(1000).default([]),
  deletes: z.array(z.object({ col, id })).max(1000).default([]),
})
