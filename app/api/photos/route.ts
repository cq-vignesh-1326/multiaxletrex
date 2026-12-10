import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { Photo } from '@/models/book'
import User from '@/models/User'

const Body = z.object({
  id: z.string().min(1).max(40),
  // JPEG shrunk on the device; ~200 KB, never more than ~600 KB
  data: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(850_000),
})

/** Stores one bill / paper photo; the record that shows it keeps the id. */
export const POST = withAuth(async (req, auth) => {
  const v = Body.safeParse(await req.json())
  if (!v.success) return NextResponse.json({ error: 'Photo too big or not an image' }, { status: 400 })
  await connectToDatabase()
  const me = await User.findById(auth.userId).select('role').lean<{ role: string }>()
  if (me?.role === 'viewer') return NextResponse.json({ error: 'View only' }, { status: 403 })
  const [head, b64] = v.data.data.split(',')
  const type = head.slice(5, head.indexOf(';'))
  await Photo.updateOne(
    { company_id: auth.companyId, doc_id: v.data.id },
    { $set: { type, data: Buffer.from(b64, 'base64'), at: new Date() } },
    { upsert: true }
  )
  return NextResponse.json({ ok: true, id: v.data.id }, { status: 201 })
})
