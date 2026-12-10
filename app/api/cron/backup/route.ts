import { NextRequest, NextResponse } from 'next/server'
import { gzipSync } from 'zlib'
import { CRON_KEY } from '@/lib/cronKey'
import { connectToDatabase } from '@/lib/db'
import { COLS } from '@/lib/convoy/types'
import { Backup, BookModels } from '@/models/book'
import Company from '@/models/Company'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Nightly online backup (Vercel Cron, see vercel.json): a gzipped copy of every company's book.
 * The last 14 are kept. The key is in lib/cronKey.ts and in the cron path in vercel.json (?key=...).
 * At most one backup per company in 20 hours, so extra calls can't push good backups out.
 */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('key') !== CRON_KEY) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await connectToDatabase()
  const companies = await Company.find({ book_started_at: { $ne: null } }).select('_id').lean<{ _id: unknown }[]>()
  let n = 0
  const since = new Date(Date.now() - 20 * 3600e3)
  for (const c of companies) {
    if (await Backup.exists({ company_id: c._id, at: { $gte: since } })) continue
    const book: Record<string, unknown> = { numbered: true }
    const lists = await Promise.all(COLS.map((col) => BookModels[col].find({ company_id: c._id }).select('-_id -__v -company_id -createdAt -updatedAt -rev').lean()))
    COLS.forEach((col, i) => { book[col] = (lists[i] as Record<string, unknown>[]).map(({ doc_id, ...rest }) => ({ id: doc_id, ...rest })) })
    await Backup.create({ company_id: c._id, data: gzipSync(JSON.stringify(book)), sheets: (book.sheets as unknown[]).length })
    const old = await Backup.find({ company_id: c._id }).sort({ at: -1 }).skip(14).select('_id').lean<{ _id: unknown }[]>()
    if (old.length) await Backup.deleteMany({ _id: { $in: old.map((o) => o._id) } })
    n++
  }
  return NextResponse.json({ ok: true, companies: n })
}
