import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/middleware'
import { connectToDatabase } from '@/lib/db'
import { sheetChanges } from '@/lib/convoy/history'
import { isEmptySheet } from '@/lib/convoy/finish'
import { fullSheet } from '@/lib/convoy/migrate'
import { DOC_SCHEMAS, SyncSchema } from '@/lib/validators'
import { BookModels, History } from '@/models/book'
import User from '@/models/User'
import type { Col } from '@/lib/convoy/types'

type Doc = Record<string, unknown>
const strip = ({ _id, __v, company_id, createdAt, updatedAt, doc_id, rev, ...rest }: Doc) => ({ id: doc_id, ...rest })

/**
 * Applies the client's changed and removed documents. Each upsert replaces the whole document,
 * but only if nobody saved it since the rev the client started from; otherwise the current copy
 * comes back as a conflict and the client merges it. Office cannot reopen or delete; View only
 * cannot change anything; only the owner changes Settings. Sheet changes go into the history.
 */
export const POST = withAuth(async (req, auth) => {
  const validation = SyncSchema.safeParse(await req.json())
  if (!validation.success) {
    return NextResponse.json({ error: 'Validation failed', details: validation.error.flatten() }, { status: 400 })
  }
  const { upserts, deletes } = validation.data

  await connectToDatabase()
  const me = await User.findOne({ _id: auth.userId, is_active: true }).select('full_name role').lean<{ full_name: string; role: string }>()
  if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const role = me.role
  if (role === 'viewer') return NextResponse.json({ error: 'View only: you cannot change the book' }, { status: 403 })
  const owner = role === 'owner'
  const company_id = auth.companyId

  const docs: { col: Col; id: string; data: Doc; base: number }[] = []
  for (const u of upserts) {
    const parsed = DOC_SCHEMAS[u.col].safeParse(u.doc)
    if (!parsed.success) {
      return NextResponse.json(
        { error: `Invalid ${u.col} document`, id: u.doc.id, details: parsed.error.flatten() },
        { status: 400 }
      )
    }
    const { id, ...data } = parsed.data
    if (u.col === 'settings' && !owner) return NextResponse.json({ error: 'Only the owner can change Settings' }, { status: 403 })
    docs.push({ col: u.col, id, data, base: u.base })
  }

  // current sheets: needed for the reopen / delete rules and the change history
  const sheetIds = [...docs.filter((d) => d.col === 'sheets').map((d) => d.id), ...deletes.filter((d) => d.col === 'sheets').map((d) => d.id)]
  const before = new Map<string, Doc>()
  if (sheetIds.length) {
    const cur = await BookModels.sheets.find({ company_id, doc_id: { $in: sheetIds } }).lean<Doc[]>()
    cur.forEach((d) => before.set(String(d.doc_id), d))
  }
  if (!owner) {
    for (const d of docs) {
      const old = d.col === 'sheets' ? before.get(d.id) : undefined
      if (old?.closed && !d.data.closed) return NextResponse.json({ error: 'Only the owner can reopen a closed sheet' }, { status: 403 })
    }
    for (const d of deletes) {
      const old = d.col === 'sheets' ? before.get(d.id) : undefined
      // an untouched new sheet may be cleaned up by anyone
      const emptySheet = d.col === 'sheets' && (!old || isEmptySheet(fullSheet(strip(old))))
      if (!emptySheet) return NextResponse.json({ error: 'Only the owner can delete' }, { status: 403 })
    }
  }

  const conflicts: { col: Col; doc: Doc; rev: number }[] = []
  const revs: { col: Col; id: string; rev: number }[] = []
  await Promise.all([
    ...docs.map(async ({ col, id, data, base }) => {
      const filter = { company_id, doc_id: id, rev: base === 0 ? { $in: [0, null] } : base }
      try {
        const res = await BookModels[col].replaceOne(filter, { ...data, company_id, doc_id: id, rev: base + 1 }, { upsert: true, runValidators: true })
        if (res.matchedCount || res.upsertedCount) { revs.push({ col, id, rev: base + 1 }); return }
      } catch (e) {
        if ((e as { code?: number }).code !== 11000) throw e
      }
      const cur = await BookModels[col].findOne({ company_id, doc_id: id }).lean<Doc>()
      if (cur) conflicts.push({ col, doc: strip(cur), rev: Number(cur.rev) || 0 })
    }),
    ...deletes.map(({ col, id }) => BookModels[col].deleteOne({ company_id, doc_id: id })),
  ])

  // history: one line per sheet per save; repeated edits of the same boxes within 3 minutes are merged
  const saved = new Set(revs.filter((r) => r.col === 'sheets').map((r) => r.id))
  await Promise.all(docs.filter((d) => d.col === 'sheets' && saved.has(d.id)).map(async (d) => {
    const old = before.get(d.id)
    if (!old) return
    const changes = sheetChanges(strip(old), { id: d.id, ...d.data })
    if (!changes.length) return
    const last = await History.findOne({ company_id, sheet_id: d.id }).sort({ at: -1 }).lean<{ _id: unknown; at: Date; user: string; changes: { path: string; from: string; to: string }[] }>()
    const same = last && last.user === me.full_name && Date.now() - +new Date(last.at) < 3 * 60e3 &&
      last.changes.length === changes.length && last.changes.every((c, i) => c.path === changes[i].path)
    if (same) {
      await History.updateOne({ _id: last!._id }, { at: new Date(), changes: changes.map((c, i) => ({ ...c, from: last!.changes[i].from })) })
    } else {
      await History.create({ company_id, sheet_id: d.id, user: me.full_name, changes: changes.slice(0, 30) })
    }
  }))

  return NextResponse.json({ ok: true, revs, conflicts, deleted: deletes.length })
})
