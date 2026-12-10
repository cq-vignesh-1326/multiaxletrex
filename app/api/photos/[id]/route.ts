import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { Photo } from '@/models/book'

/** The photo itself (only for the user's own company). */
export const GET = withAuth<{ params: { id: string } }>(async (_req, auth, { params }) => {
  await connectToDatabase()
  const p = await Photo.findOne({ company_id: auth.companyId, doc_id: params.id }).lean<{ type: string; data: unknown }>()
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  // lean() gives a BSON Binary, whose bytes are in .buffer
  const d = p.data as Buffer | { buffer: Uint8Array }
  const buf = Buffer.isBuffer(d) ? d : Buffer.from(d.buffer)
  return new NextResponse(new Uint8Array(buf), { headers: { 'Content-Type': p.type || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' } })
})
