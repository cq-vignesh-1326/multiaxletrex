// Shapes of the Convoy book. Number fields hold whatever the user typed ('' / string)
// on the client and are normalised to number | null by the API before storage.
export type Numish = number | string | null | undefined
export type PaidBy = 'driver' | 'office'
export type PayMode = 'account' | 'cheque' | 'gpay' | 'driver'

export type CatKey = 'diesel' | 'other' | 'rto' | 'pc' | 'extra' | 'toll' | 'naka' | 'workshop'

export interface Payment {
  date: string
  mode: PayMode
  amount: Numish
  note: string
  /** bill photo ids */
  photos?: string[]
}

export interface Load {
  date: string
  from: string
  to: string
  /** who pays the rent; typed with suggestions from earlier names */
  party?: string
  goods: string
  ton: Numish
  /** Rate per ton as typed on the paper sheet; not used in any total. */
  perTon?: Numish
  rent: Numish
  comm?: Numish
  loading: Numish
  unloading: Numish
  payments: Payment[]
}

export interface Line {
  date: string
  desc: string
  amount: Numish
  by: PaidBy
  litres?: Numish
  rate?: Numish
  photos?: string[]
}

export interface Advance {
  date: string
  mode: string
  amount: Numish
  note: string
}

export interface Sheet {
  id: string
  no: string
  paperNo?: string
  vehicle: string
  driver: string
  driver2: string
  cleaner: string
  from: string
  to: string
  startKm: Numish
  endKm: Numish
  totalKm: Numish
  commPct: Numish
  bataPct: Numish
  loads: Load[]
  commBy: PaidBy
  loadBy: PaidBy
  unloadBy: PaidBy
  lines: Record<CatKey, Line[]>
  cleanerBata: Numish
  driverExtra: Numish
  advances: Advance[]
  settled: boolean
  /** date the driver account was settled, YYYY-MM-DD */
  settledAt?: string
  /** id of the sheet this sheet's driver balance was carried to */
  carriedTo?: string
  /** Finish box: sheet closed and locked (both checks complete) */
  closed?: boolean
  /** date closed, YYYY-MM-DD */
  closedAt?: string
  /** name of the person who closed it */
  closedBy?: string
  /** Office check ticks: rentbill, diesel, toll, receipts, driver, paper */
  checks?: Record<string, boolean>
  created: number
}

export interface Person {
  id: string
  name: string
  role: 'driver' | 'cleaner'
  phone: string
  /** driving licence valid until, YYYY-MM-DD */
  licence?: string
}

export interface Vehicle {
  id: string
  reg: string
  model: string
}

export type LedgerType = 'salary' | 'paid' | 'returned' | 'adj'

export interface LedgerEntry {
  id: string
  date: string
  driver: string
  type: LedgerType
  amount: Numish
  note: string
}

/** Party (customer) details; their loads are found by name on the trip sheets. */
export interface Party {
  id: string
  name: string
  place: string
  phone: string
  gst: string
}

export type PaperKind = 'insurance' | 'fc' | 'permit' | 'tax' | 'pollution'
export interface Paper {
  id: string
  vehicle: string
  kind: PaperKind
  /** valid until, YYYY-MM-DD */
  until: string
  photos?: string[]
}

/** Fleet care log: a service done (with when it is next due) or tyres fitted. */
export interface Service {
  id: string
  kind: 'service' | 'tyre'
  vehicle: string
  date: string
  /** work done, or tyre position (front pair, rear 4…) */
  work: string
  km: Numish
  nextKm: Numish
  nextDate: string
  note: string
}

export type EntryDir = 'in' | 'out' | 'own-in' | 'own-out'

/** Business book line (Accounts): income other than trips, or a business expense. */
export interface Entry {
  id: string
  date: string
  /** in: other income · out: expense · own-in / own-out: owner money put in / taken out (never income or expense).
   *  An adjustment is in (+, adds to income) or out (−, adds to expense) with head 'adjust'. */
  dir: EntryDir
  head: string
  amount: Numish
  /** cash, or a bank account / wallet name */
  from: string
  vehicle: string
  note: string
  /** repeats every month on the same day (EMI) */
  repeat?: boolean
  /** last month it repeats, YYYY-MM ('' = keeps going) */
  until?: string
  photos?: string[]
}

export interface Item { k: string; en: string; ta: string }
/** Lists and details the owner can edit; one document with id 'main'. */
export interface Settings {
  id: string
  officeChecks: Item[]
  /** renamed / hidden trip expense heads, by CatKey */
  catNames: Record<string, { en?: string; ta?: string; hide?: boolean }>
  /** renamed payment ways, by PayMode */
  payNames: Record<string, { en?: string; ta?: string }>
  bizHeads: Item[]
  banks: string[]
  biz: { name: string; phone: string; address: string; gst: string }
  remind: { papers: number; party: number; mileage: number }
}

export interface Book {
  sheets: Sheet[]
  ledger: LedgerEntry[]
  people: Person[]
  vehicles: Vehicle[]
  parties: Party[]
  papers: Paper[]
  services: Service[]
  entries: Entry[]
  settings: Settings[]
}

export const COLS = ['sheets', 'ledger', 'people', 'vehicles', 'parties', 'papers', 'services', 'entries', 'settings'] as const
export type Col = (typeof COLS)[number]
