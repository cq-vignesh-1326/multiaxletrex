import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { COLS } from '@/lib/convoy/types'
import { BookModels } from '@/models/book'
import Company from '@/models/Company'

export const dynamic = 'force-dynamic'

/**
 * The whole book for the user's company, in the shape the client keeps in memory.
 * `revs` holds each record's save count ("col/id" → rev) so a later save can tell if someone else saved in between.
 */
export const GET = withAuth(async (_req, auth) => {
  await connectToDatabase()
  const company = await Company.findById(auth.companyId).lean<{ book_started_at: Date | null }>()
  const lists = await Promise.all(
    COLS.map((c) => BookModels[c].find({ company_id: auth.companyId }).select('-_id -__v -company_id -createdAt -updatedAt').lean())
  )
  const body: Record<string, unknown> = { started: !!company?.book_started_at }
  const revs: Record<string, number> = {}
  COLS.forEach((c, i) => {
    body[c] = (lists[i] as Record<string, unknown>[]).map(({ doc_id, rev, ...rest }) => {
      revs[c + '/' + doc_id] = Number(rev) || 0
      return { id: doc_id, ...rest }
    })
  })
  body.revs = revs
  return NextResponse.json(body)
})
