'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { bumpCalc } from '@/lib/convoy/calc'
import { isEmptySheet } from '@/lib/convoy/finish'
import { merge3, stable } from '@/lib/convoy/merge'
import { fullSheet } from '@/lib/convoy/migrate'
import { applySettings, settingsOf } from '@/lib/convoy/settings'
import { COLS, type Book, type Col } from '@/lib/convoy/types'

export type SyncMode = 'loading' | 'pending' | 'shared' | 'error'
export type Role = 'owner' | 'staff' | 'viewer'

interface Session {
  user: { id: string; email: string; full_name: string; role: Role }
  company: { name: string }
  /** Claude is set up on the server (Fill and Scan bill). */
  ai?: boolean
}

interface BookCtx {
  book: Book
  /** Bumps on every change; use as a memo dependency. */
  version: number
  session: Session
  /** owner: everything; edit: Owner or Office (View only cannot change anything) */
  can: { edit: boolean; owner: boolean }
  mode: SyncMode
  saving: boolean
  /** no internet: changes are kept on this device and sent when it is back */
  offline: boolean
  err: string
  monthF: string
  setMonthF: (m: string) => void
  /** Trip sheets vehicle filter ('' = all). */
  vehicleF: string
  setVehicleF: (v: string) => void
  /** Change the book in place; the change is saved online shortly after. */
  mutate: (fn: (b: Book) => void) => void
  /** Replace the whole book (restore / sample / start empty) and mark it started. */
  replaceAll: (b: Book) => Promise<void>
  toast: (msg: string, ms?: number) => void
}

const Ctx = createContext<BookCtx | null>(null)
export const useBook = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useBook outside BookProvider')
  return c
}

export const emptyBook = (): Book => ({ sheets: [], ledger: [], people: [], vehicles: [], parties: [], papers: [], services: [], entries: [], settings: [] })
const BATCH = 200
type Pending = Record<string, { col: Col; id: string; doc: unknown | null; base: number; was: string | null }>
const PKEY = 'pm-pending'

/** Replace (or add / remove) one record in the book in place. */
function put(b: Book, col: Col, id: string, doc: unknown | null) {
  const list = b[col] as { id: string }[]
  const i = list.findIndex((x) => x.id === id)
  const v = doc && col === 'sheets' ? fullSheet(doc as Record<string, unknown>) : (doc as { id: string } | null)
  if (!v) { if (i >= 0) list.splice(i, 1); return }
  if (i >= 0) list[i] = v as { id: string }
  else list.push(v as { id: string })
}

export function BookProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const bookRef = useRef<Book>(emptyBook())
  /** last saved copy of each record ("col/id" → stable JSON) */
  const synced = useRef<Record<string, string>>({})
  /** save count of each record on the server */
  const revs = useRef<Record<string, number>>({})
  const busy = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const retry = useRef<ReturnType<typeof setTimeout>>()
  const [version, setVersion] = useState(0)
  const [session, setSession] = useState<Session | null>(null)
  const [mode, setMode] = useState<SyncMode>('loading')
  const [saving, setSaving] = useState(false)
  const [offline, setOffline] = useState(false)
  const [err, setErr] = useState('')
  const [monthF, setMonthF] = useState('All')
  const [vehicleF, setVehicleF] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const toastT = useRef<ReturnType<typeof setTimeout>>()
  const roleRef = useRef<Role>('staff')
  /** unsent changes are kept per login on this device */
  const pkey = useRef(PKEY)

  const toast = useCallback((m: string, ms = 2400) => {
    setToastMsg(m)
    clearTimeout(toastT.current)
    toastT.current = setTimeout(() => setToastMsg(''), ms)
  }, [])

  const dirty = useCallback(() => {
    const out: { key: string; col: Col; id: string; doc: unknown | null }[] = []
    const present = new Set<string>()
    COLS.forEach((c) => (bookRef.current[c] as { id: string }[]).forEach((it) => {
      const key = c + '/' + it.id
      present.add(key)
      if (synced.current[key] !== stable(it)) out.push({ key, col: c, id: it.id, doc: it })
    }))
    Object.keys(synced.current).forEach((key) => {
      if (!present.has(key)) {
        const [col, id] = key.split('/') as [Col, string]
        out.push({ key, col, id, doc: null })
      }
    })
    return out
  }, [])

  /** Keep unsent changes on this device, so closing the tab while offline loses nothing. */
  const keepPending = useCallback(() => {
    try {
      const list = dirty()
      if (!list.length) { localStorage.removeItem(pkey.current); return }
      const p: Pending = {}
      list.forEach((x) => { p[x.key] = { col: x.col, id: x.id, doc: x.doc, base: revs.current[x.key] || 0, was: synced.current[x.key] ?? null } })
      localStorage.setItem(pkey.current, JSON.stringify(p))
    } catch { /* storage full or private mode */ }
  }, [dirty])

  const flush = useCallback(async () => {
    if (busy.current || roleRef.current === 'viewer') return
    busy.current = true
    setSaving(true)
    clearTimeout(retry.current)
    const clashes: string[] = []
    try {
      let list = dirty()
      let rounds = 0
      while (list.length && rounds++ < 8) {
        const part = list.slice(0, BATCH)
        const snap = part.map((x) => (x.doc ? stable(x.doc) : null))
        const res = await fetch('/api/book/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            upserts: part.filter((x) => x.doc).map((x) => ({ col: x.col, doc: x.doc, base: revs.current[x.key] || 0 })),
            deletes: part.filter((x) => !x.doc).map((x) => ({ col: x.col, id: x.id })),
          }),
        })
        if (res.status === 401) { router.replace('/login'); return }
        const body = await res.json().catch(() => ({}))
        if (res.status === 403) {
          // not allowed for this login: show why and put the book back as saved
          toast(`${body.error || 'Not allowed'} / அனுமதி இல்லை`, 5000)
          Object.keys(synced.current).forEach((k) => { const [c, id] = k.split('/') as [Col, string]; put(bookRef.current, c, id, JSON.parse(synced.current[k])) })
          COLS.forEach((c) => (bookRef.current[c] as { id: string }[]).filter((x) => !synced.current[c + '/' + x.id]).forEach((x) => put(bookRef.current, c, x.id, null)))
          bumpCalc()
          setVersion((v) => v + 1)
          keepPending()
          return
        }
        if (!res.ok) {
          console.error('Sync failed', body)
          setErr(body.error || 'error')
          return
        }
        const conflicted = new Set<string>((body.conflicts || []).map((c: { col: Col; doc: { id: string } }) => c.col + '/' + c.doc.id))
        part.forEach((x, i) => {
          if (conflicted.has(x.key)) return
          if (snap[i] === null) { delete synced.current[x.key]; delete revs.current[x.key] } else synced.current[x.key] = snap[i]!
        })
        ;(body.revs || []).forEach((r: { col: Col; id: string; rev: number }) => { revs.current[r.col + '/' + r.id] = r.rev })
        // someone else saved these first: keep both sets of changes where they don't overlap
        ;(body.conflicts || []).forEach((c: { col: Col; doc: Record<string, unknown> & { id: string }; rev: number }) => {
          const key = c.col + '/' + c.doc.id
          const mine = (bookRef.current[c.col] as { id: string }[]).find((x) => x.id === c.doc.id)
          const base = synced.current[key] ? JSON.parse(synced.current[key]) : undefined
          const theirs = c.col === 'sheets' ? fullSheet(c.doc) : c.doc
          const m = merge3(base, mine, theirs)
          if (m.clashes.length) {
            const name = c.col === 'sheets' ? (theirs as { no?: string }).no || 'a sheet' : c.col
            clashes.push(`${name}: ${m.clashes.slice(0, 3).join(', ')}`)
          }
          put(bookRef.current, c.col, c.doc.id, m.value)
          synced.current[key] = stable(theirs)
          revs.current[key] = c.rev
        })
        if (conflicted.size) { bumpCalc(); setVersion((v) => v + 1) }
        list = dirty()
      }
      setErr('')
      setOffline(false)
      keepPending()
    } catch (e) {
      // no internet: keep the changes here and try again shortly
      console.error('Sync failed', e)
      setOffline(true)
      keepPending()
      retry.current = setTimeout(() => flushRef.current(), 15000)
    } finally {
      busy.current = false
      setSaving(false)
      if (clashes.length) {
        toast(`Someone else changed the same entry at the same time; their value was kept — please check: ${clashes.join(' · ')} / வேறு ஒருவர் அதே நேரம் மாற்றினார், செக் செய்யவும்`, 9000)
      }
    }
  }, [dirty, router, toast, keepPending])

  const flushRef = useRef(flush)
  flushRef.current = flush

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flushRef.current(), 700)
  }, [])

  const mutate = useCallback((fn: (b: Book) => void) => {
    if (roleRef.current === 'viewer') { toast('View only — you cannot change the book / பார்க்க மட்டும்'); return }
    bumpCalc()
    fn(bookRef.current)
    applySettings(settingsOf(bookRef.current))
    bumpCalc()
    setVersion((v) => v + 1)
    keepPending()
    schedule()
  }, [schedule, toast, keepPending])

  const load = useCallback(async () => {
    const res = await fetch('/api/book', { cache: 'no-store' })
    if (res.status === 401) { router.replace('/login'); return }
    if (!res.ok) { setMode('error'); setErr('Could not load the book'); return }
    const data = await res.json()
    const b = emptyBook()
    COLS.forEach((c) => { (b as unknown as Record<Col, unknown[]>)[c] = data[c] || [] })
    b.sheets = b.sheets.map(fullSheet)
    bookRef.current = b
    synced.current = {}
    revs.current = data.revs || {}
    COLS.forEach((c) => (b[c] as { id: string }[]).forEach((it) => { synced.current[c + '/' + it.id] = stable(it) }))

    // changes made on this device while offline (or the tab closed before they were sent)
    let pending: Pending = {}
    try { pending = JSON.parse(localStorage.getItem(pkey.current) || '{}') } catch { /* ignore */ }
    let restored = 0
    Object.entries(pending).forEach(([key, p]) => {
      const cur = (b[p.col] as { id: string }[]).find((x) => x.id === p.id)
      if ((revs.current[key] || 0) === p.base) put(b, p.col, p.id, p.doc)
      else if (p.doc && cur) put(b, p.col, p.id, merge3(p.was ? JSON.parse(p.was) : undefined, p.doc, cur).value)
      restored++
    })

    // untouched sheets older than 12 hours are dropped (a sheet just started on another device is kept)
    const old = Date.now() - 12 * 36e5
    const stale = b.sheets.filter((s) => isEmptySheet(s) && (s.created || 0) < old && !location.pathname.includes(s.id))
    if (stale.length && data.started && roleRef.current !== 'viewer') b.sheets = b.sheets.filter((s) => !stale.includes(s))
    if ((stale.length || restored) && roleRef.current !== 'viewer') schedule()
    applySettings(settingsOf(b))
    bumpCalc()
    setMode(data.started ? 'shared' : 'pending')
    setVersion((v) => v + 1)
  }, [router, schedule])

  const replaceAll = useCallback(async (b: Book) => {
    const full = { ...emptyBook(), ...b }
    // a restore keeps the current Settings when the backup has none
    if (!full.settings.length) full.settings = bookRef.current.settings
    bookRef.current = full
    applySettings(settingsOf(full))
    bumpCalc()
    setVersion((v) => v + 1)
    await fetch('/api/book/start', { method: 'POST' })
    setMode('shared')
    clearTimeout(timer.current)
    await flush()
  }, [flush])

  useEffect(() => {
    (async () => {
      const me = await fetch('/api/auth/me', { cache: 'no-store' })
      if (!me.ok) { router.replace('/login'); return }
      const s: Session = await me.json()
      roleRef.current = s.user.role
      pkey.current = `${PKEY}:${s.user.id}`
      setSession(s)
      await load()
    })().catch(() => { setMode('error'); setErr('offline') })
  }, [load, router])

  // pick up changes made on other devices when the office comes back to this tab
  useEffect(() => {
    const onFocus = () => {
      if (mode !== 'shared' || busy.current) return
      const a = document.activeElement
      if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA')) return
      if (dirty().length) return
      load().catch(() => {})
    }
    const onOnline = () => { setOffline(false); flushRef.current() }
    const onOffline = () => setOffline(true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [mode, dirty, load])

  // don't lose the last few keystrokes when the tab closes (they are also kept on this device)
  useEffect(() => {
    const onHide = (e: BeforeUnloadEvent) => {
      if (dirty().length) {
        keepPending()
        flush()
        if (navigator.onLine) e.preventDefault()
      }
    }
    window.addEventListener('beforeunload', onHide)
    return () => window.removeEventListener('beforeunload', onHide)
  }, [dirty, flush, keepPending])

  const value = useMemo<BookCtx | null>(() => session && {
    book: bookRef.current, version, session,
    can: { edit: session.user.role !== 'viewer', owner: session.user.role === 'owner' },
    mode, saving, offline, err, monthF, setMonthF, vehicleF, setVehicleF, mutate, replaceAll, toast,
  }, [session, version, mode, saving, offline, err, monthF, vehicleF, mutate, replaceAll, toast])

  if (!value || mode === 'loading') {
    return <div className="boot-screen"><span className="spinner" aria-hidden="true" />Loading… <span className="ta">ஏற்றுகிறது…</span></div>
  }
  return (
    <Ctx.Provider value={value}>
      {children}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  )
}
