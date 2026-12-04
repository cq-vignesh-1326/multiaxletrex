// What Quick add asks Claude for, and how its answer becomes quick-add fields.
import { z } from 'zod'
import { CAT_KEYS } from './constants'
import type { QFill, QType } from './smart'
import type { PaidBy, PayMode } from './types'

const TYPES = ['advance', 'rent', ...CAT_KEYS] as [QType, ...QType[]]
const ADV: Record<string, string> = { gpay: 'GPay', cash: 'Cash', bank: 'Bank transfer', diesel_card: 'Diesel card' }
const PAY: PayMode[] = ['account', 'cheque', 'gpay', 'driver']

export const ASK_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export const AskSchema = z.object({
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  text: z.string().trim().min(1).max(500).optional(),
  image: z.object({ type: z.enum(ASK_IMAGE_TYPES), data: z.string().min(1).max(4_000_000).regex(/^[A-Za-z0-9+/]+=*$/) }).optional(),
}).refine((b) => !!b.text !== !!b.image, 'Send either text or image')

/** JSON the model must return. Unknown values are '' or 0 so every field is always present. */
export const ANSWER_FORMAT = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['entries'],
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['type', 'date', 'amount', 'litres', 'rate', 'place', 'paid_by', 'advance_mode', 'rent_mode'],
          properties: {
            type: { type: 'string', enum: TYPES },
            date: { type: 'string', description: 'YYYY-MM-DD, or empty when not given' },
            amount: { type: 'number', description: 'Rupees; 0 when not given' },
            litres: { type: 'number', description: 'Diesel only; otherwise 0' },
            rate: { type: 'number', description: 'Diesel rupees per litre; otherwise 0' },
            place: { type: 'string', description: 'Place, bunk or short detail in English letters; may be empty' },
            paid_by: { type: 'string', enum: ['driver', 'office', 'unknown'] },
            advance_mode: { type: 'string', enum: [...Object.keys(ADV), 'unknown'] },
            rent_mode: { type: 'string', enum: [...PAY, 'unknown'] },
          },
        },
      },
    },
  },
}

const AnswerSchema = z.object({
  entries: z.array(z.object({
    type: z.enum(TYPES), date: z.string(), amount: z.number(), litres: z.number(), rate: z.number(), place: z.string(),
    paid_by: z.string(), advance_mode: z.string(), rent_mode: z.string(),
  })),
})

export const rules = (today: string) => `You read money entries for the accounts of a truck transport office in Tamil Nadu. Input is English, Tamil or a mix.
Today is ${today}. Return every separate money entry you find, in order. Return no entries when there are none.

Types: diesel; toll (also FASTag and bridge, பாலம்); rto; pc (police); naka (checkpost); extra (extra bata, பின்படி); workshop (repair, tyre, puncture, பட்டறை); other (any other trip expense); advance (money the office gave the driver); rent (money received for a load, not the agreed rent itself).
paid_by: "cash", கேஷ் or driver means driver. Card, FASTag or office means office. Otherwise unknown.
advance_mode applies to advance only. rent_mode applies to rent only: account (bank transfer), cheque, gpay, or driver (the driver collected cash).
Amounts are in rupees. For diesel, amount = litres × rate when the amount is not given.
Dates on paper are day/month/year. Write places in English letters. Do not guess numbers you cannot read; leave them 0.`

export const SCAN_PROMPT = `Read every money entry on this photo. It may be a pump bill, a toll or FASTag slip, an RTO, police or checkpost receipt, a workshop bill, or a handwritten trip sheet in Tamil or English. Use the date on the bill itself, and leave it empty when the bill shows none. Count each payment once: skip sub-totals, totals and balances when their lines are listed.`

/** Checks the model's JSON and turns it into quick-add fields. Throws when it is not the agreed shape. */
export function readAnswer(json: string): QFill[] {
  return AnswerSchema.parse(JSON.parse(json)).entries.map((e) => {
    const pos = (n: number) => (n > 0 && isFinite(n) ? Math.round(n * 100) / 100 : undefined)
    const diesel = e.type === 'diesel'
    const f: QFill = {
      type: e.type,
      amount: pos(e.amount),
      litres: diesel ? pos(e.litres) : undefined,
      rate: diesel ? pos(e.rate) : undefined,
      place: e.place.trim().slice(0, 300) || undefined,
      by: e.paid_by === 'driver' || e.paid_by === 'office' ? (e.paid_by as PaidBy) : undefined,
      advMode: ADV[e.advance_mode],
      payMode: PAY.find((m) => m === e.rent_mode),
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(e.date) && !isNaN(Date.parse(e.date))) f.date = e.date
    if (!f.amount && f.litres && f.rate) f.amount = Math.round(f.litres * f.rate)
    return f
  }).filter((f) => f.amount || f.litres)
}
