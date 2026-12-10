import { NextResponse } from 'next/server'
import { gunzipSync } from 'zlib'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { Backup } from '@/models/book'

export const dynamic = 'force-dynamic'

/** Nightly backups of this company: list (time, sheets), or ?at=<iso> to download one as JSON. */
export const GET = withAuth(async (req, auth) => {
  await connectToDatabase()
  const at = req.nextUrl.searchParams.get('at')
  if (at) {
    const b = await Backup.findOne({ company_id: auth.companyId, at: new Date(at) }).lean<{ data: unknown; at: Date }>()
    if (!b) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const d = b.data as Buffer | { buffer: Uint8Array }
    const json = gunzipSync(Buffer.isBuffer(d) ? d : Buffer.from(d.buffer)).toString('utf8')
    return new NextResponse(json, {
      headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="backup-${b.at.toISOString().slice(0, 10)}.json"` },
    })
  }
  const list = await Backup.find({ company_id: auth.companyId }).sort({ at: -1 }).select('at sheets -_id').lean()
  return NextResponse.json({ backups: list, on: true })
}, { ownerOnly: true })
