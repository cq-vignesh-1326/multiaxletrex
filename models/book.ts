// The four book collections. Every document is keyed by (company_id, doc_id) where
// doc_id is the id the client generated, so the client can write without a round trip.
import mongoose, { Schema } from 'mongoose'
import { CAT_KEYS } from '@/lib/convoy/constants'
import type { Col } from '@/lib/convoy/types'

const N = { type: Number, default: null }
const S = { type: String, default: '' }
const paidBy = { type: String, enum: ['driver', 'office'], default: 'driver' }
const owned = {
  company_id: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  doc_id: { type: String, required: true },
  /** bumps on every save; a save based on an older rev is refused (two people, same record) */
  rev: { type: Number, default: 0 },
}
const photos = { type: [String], default: undefined }

const paymentSchema = new Schema({ date: S, mode: { type: String, enum: ['account', 'cheque', 'gpay', 'driver'], default: 'account' }, amount: N, note: S, photos }, { _id: false })
const loadSchema = new Schema({ date: S, from: S, to: S, party: S, goods: S, ton: N, perTon: N, rent: N, comm: N, loading: N, unloading: N, payments: [paymentSchema] }, { _id: false })
const lineSchema = new Schema({ date: S, desc: S, amount: N, by: paidBy, litres: N, rate: N, photos }, { _id: false })
const advanceSchema = new Schema({ date: S, mode: S, amount: N, note: S }, { _id: false })

const sheetSchema = new Schema(
  {
    ...owned,
    no: S, paperNo: S, vehicle: S, driver: S, driver2: S, cleaner: S, from: S, to: S,
    startKm: N, endKm: N, totalKm: N, commPct: N, bataPct: N,
    loads: [loadSchema],
    commBy: paidBy, loadBy: paidBy, unloadBy: paidBy,
    lines: new Schema(Object.fromEntries(CAT_KEYS.map((k) => [k, [lineSchema]])), { _id: false }),
    cleanerBata: N, driverExtra: N,
    advances: [advanceSchema],
    settled: { type: Boolean, default: false },
    settledAt: S,
    carriedTo: S,
    closed: { type: Boolean, default: false },
    closedAt: S,
    closedBy: S,
    // keyed by the Office check items, which the owner can edit
    checks: { type: Schema.Types.Mixed, default: {} },
    created: Number,
  },
  { timestamps: true }
)

const personSchema = new Schema({ ...owned, name: S, role: { type: String, enum: ['driver', 'cleaner'], default: 'driver' }, phone: S, licence: S }, { timestamps: true })
const vehicleSchema = new Schema({ ...owned, reg: S, model: S }, { timestamps: true })
const ledgerSchema = new Schema(
  { ...owned, date: S, driver: S, type: { type: String, enum: ['salary', 'paid', 'returned', 'adj'] }, amount: N, note: S },
  { timestamps: true }
)

const item = new Schema({ k: S, en: S, ta: S }, { _id: false })
const partySchema = new Schema({ ...owned, name: S, place: S, phone: S, gst: S }, { timestamps: true })
const paperSchema = new Schema({ ...owned, vehicle: S, kind: S, until: S, photos }, { timestamps: true })
const serviceSchema = new Schema({ ...owned, kind: { type: String, enum: ['service', 'tyre'], default: 'service' }, vehicle: S, date: S, work: S, km: N, nextKm: N, nextDate: S, note: S }, { timestamps: true })
const entrySchema = new Schema(
  { ...owned, date: S, dir: { type: String, enum: ['in', 'out', 'own-in', 'own-out'], default: 'out' }, head: S, amount: N, from: S, vehicle: S, note: S, repeat: Boolean, until: S, photos },
  { timestamps: true }
)
const settingsSchema = new Schema(
  {
    ...owned,
    officeChecks: [item], bizHeads: [item], banks: [String],
    catNames: { type: Schema.Types.Mixed, default: {} }, payNames: { type: Schema.Types.Mixed, default: {} },
    biz: new Schema({ name: S, phone: S, address: S, gst: S }, { _id: false }),
    remind: new Schema({ papers: N, party: N, mileage: N }, { _id: false }),
  },
  { timestamps: true, minimize: false }
)

for (const s of [sheetSchema, personSchema, vehicleSchema, ledgerSchema, partySchema, paperSchema, serviceSchema, entrySchema, settingsSchema]) {
  s.index({ company_id: 1, doc_id: 1 }, { unique: true })
}

const model = (name: string, schema: Schema) => mongoose.models[name] || mongoose.model(name, schema)

export const BookModels: Record<Col, mongoose.Model<any>> = {
  sheets: model('Sheet', sheetSchema),
  people: model('Person', personSchema),
  vehicles: model('Vehicle', vehicleSchema),
  ledger: model('LedgerEntry', ledgerSchema),
  parties: model('Party', partySchema),
  papers: model('Paper', paperSchema),
  services: model('Service', serviceSchema),
  entries: model('Entry', entrySchema),
  settings: model('Settings', settingsSchema),
}

/** Who changed which amount on a trip sheet, from what to what, and when. */
const historySchema = new Schema({
  company_id: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  sheet_id: { type: String, required: true },
  at: { type: Date, default: Date.now },
  user: S,
  changes: [new Schema({ path: S, label: S, from: S, to: S }, { _id: false })],
})
historySchema.index({ company_id: 1, sheet_id: 1, at: -1 })
export const History = model('History', historySchema)

/** Bill and paper photos, shrunk on the phone to about 200 KB. */
const photoSchema = new Schema({
  company_id: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  doc_id: { type: String, required: true },
  type: S,
  data: Buffer,
  at: { type: Date, default: Date.now },
})
photoSchema.index({ company_id: 1, doc_id: 1 }, { unique: true })
export const Photo = model('Photo', photoSchema)

/** Nightly copy of each company's whole book (last 14 kept). */
const backupSchema = new Schema({
  company_id: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
  at: { type: Date, default: Date.now },
  data: Buffer,
  sheets: Number,
})
export const Backup = model('Backup', backupSchema)
