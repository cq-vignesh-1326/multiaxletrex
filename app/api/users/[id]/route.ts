import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { UpdateUserSchema } from '@/lib/validators'
import User from '@/models/User'

/** Owner changes another login's role (Office / View only) or turns it off. The owner login itself is not changed here. */
export const PATCH = withAuth<{ params: { id: string } }>(async (req, auth, { params }) => {
  const v = UpdateUserSchema.safeParse(await req.json())
  if (!v.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 })
  await connectToDatabase()
  const res = await User.updateOne({ _id: params.id, company_id: auth.companyId, role: { $ne: 'owner' } }, { $set: v.data })
  if (!res.matchedCount) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}, { ownerOnly: true })
