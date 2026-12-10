import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { History } from '@/models/book'

export const dynamic = 'force-dynamic'

/** Change history of one trip sheet, newest first (last 200). */
export const GET = withAuth<{ params: { sheetId: string } }>(async (_req, auth, { params }) => {
  await connectToDatabase()
  const list = await History.find({ company_id: auth.companyId, sheet_id: params.sheetId })
    .sort({ at: -1 }).limit(200).select('-_id -__v -company_id').lean()
  return NextResponse.json({ history: list })
})
