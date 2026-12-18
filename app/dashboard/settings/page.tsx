'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CATS, PMODES } from '@/lib/convoy/constants'
import { T, today, uid } from '@/lib/convoy/format'
import { migrate } from '@/lib/convoy/migrate'
import { defaultSettings, settingsOf } from '@/lib/convoy/settings'
import type { Item, Settings } from '@/lib/convoy/types'
import { bookSheets, download, xlsx } from '@/lib/convoy/xlsx'
import { useBook } from '@/components/convoy/BookProvider'
import { ROLE_NAME } from '@/components/convoy/Shell'
import { B, ConfirmButton, Head, Modal, TextSizeSwitch, ThemeSwitch } from '@/components/convoy/ui'

type ListKey = 'cats' | 'biz' | 'pay' | 'office' | 'banks'

export default function SettingsPage() {
  const { book, mutate, toast, can, session } = useBook()
  const st = settingsOf(book)
  const [edit, setEdit] = useState<ListKey | null>(null)
  const router = useRouter()

  /** Change the settings document (created on first change). */
  const save = (fn: (x: Settings) => void) => mutate((b) => {
    let doc = b.settings.find((x) => x.id === 'main')
    if (!doc) { doc = defaultSettings(); b.settings.push(doc) }
    Object.assign(doc, settingsOf(b))
    fn(doc)
  })

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.replace('/login')
  }

  const lists: [ListKey, string, string, string][] = [
    ['cats', `Trip expense heads (${CATS.slice(1).map((c) => c.en.toLowerCase()).slice(0, 4).join(', ')}…)`, 'டிரிப் செலவு வகை', ''],
    ['biz', `Business expense heads (${st.bizHeads.slice(0, 3).map((h) => h.en).join(', ')}…)`, 'பிசினஸ் செலவு வகை', ''],
    ['pay', `Payment ways (${PMODES.map((m) => m[1]).join(', ')})`, 'பணம் வந்த வழி', ''],
    ['office', `Office check items (${st.officeChecks.length})`, 'ஆபிஸ் செக்', ''],
    ['banks', `Bank accounts and wallets (${st.banks.length})`, 'பேங்க் / வாலட்', ''],
  ]

  return (
    <>
      <Head title={<B en="Settings" ta="செட்டிங்ஸ்" />} sub={<B en={`${session.company.name} · ${session.user.full_name} (${ROLE_NAME[session.user.role][0]})`} ta={ROLE_NAME[session.user.role][1]} />}>
        <button type="button" className="ghost" onClick={logout}><B en="Log out" ta="வெளியேறு" /></button>
      </Head>
      <div className="setgrid">
        <section className="panel">
          <h2><B en="Screen" ta="ஸ்கிரீன்" /></h2>
          <div className="set-b">
            <span className="note"><B en="Theme" ta="ஸ்கிரீன் கலர்" /></span>
            <ThemeSwitch />
            <span className="note"><B en="Text size" ta="எழுத்து அளவு" /></span>
            <TextSizeSwitch />
            <span className="note"><i className="dot warn" aria-hidden="true" /> <B en="Saved on this device only" ta="இந்த டிவைஸில் மட்டும் சேவ்" /></span>
          </div>
        </section>

        <People />

        <section className="panel">
          <h2><B en="Lists you can edit" ta="பட்டியல்கள்" /></h2>
          <ul className="set-l">
            {lists.map(([k, en, ta]) => (
              <li key={k}><span><B en={en} ta={ta} /></span><button type="button" className="link" onClick={() => setEdit(k)}>{can.owner ? <B en="Edit" ta="மாற்று" /> : <B en="See" ta="பார்" />}</button></li>
            ))}
          </ul>
        </section>

        <Backup />

        <section className="panel">
          <h2><B en="Business details" ta="நிறுவன விவரம்" /></h2>
          <div className="set-b">
            <div className="set-logo"><span><B en="Logo" ta="லோகோ" /></span>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/logo.jpg" alt="Logo" /></div>
            {([['name', 'Name on PDFs', 'PDF-ல் பெயர்'], ['phone', 'Phone', 'போன்'], ['address', 'Address', 'முகவரி'], ['gst', 'GST no.', 'GST எண்']] as const).map(([k, en, ta]) => (
              <div className="f" key={k}>
                <label htmlFor={'biz-' + k}>{en} <span className="ta">{ta}</span></label>
                <input id={'biz-' + k} defaultValue={st.biz[k]} key={st.biz[k]} readOnly={!can.owner}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v !== st.biz[k]) { save((x) => { x.biz = { ...x.biz, [k]: v } }); toast('Saved / சேவ் ஆனது') } }} />
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2><B en="Reminders" ta="நினைவூட்டல்" /></h2>
          <div className="set-b">
            {([['papers', 'Papers expiring — days before', 'பேப்பர் முடியும் முன் (நாள்)'], ['party', 'Party rent pending — after days', 'பார்ட்டி பெண்டிங் (நாள் கழித்து)'], ['mileage', 'Mileage drop alert — % below usual', 'மைலேஜ் குறைவு %']] as const).map(([k, en, ta]) => (
              <div className="f row-f" key={k}>
                <label htmlFor={'rm-' + k}>{en} <span className="ta">{ta}</span></label>
                <input id={'rm-' + k} className="n" inputMode="numeric" defaultValue={st.remind[k]} key={st.remind[k]} readOnly={!can.owner}
                  onBlur={(e) => { const v = Math.max(1, Math.round(+e.target.value || 0)); if (v !== st.remind[k]) { save((x) => { x.remind = { ...x.remind, [k]: v } }); toast('Saved / சேவ் ஆனது') } }} />
              </div>
            ))}
          </div>
        </section>
      </div>
      {edit && <ListEditor k={edit} st={st} readOnly={!can.owner} onClose={() => setEdit(null)} save={save} />}
    </>
  )
}

// ---------- the five editable lists ----------
function ListEditor({ k, st, readOnly, onClose, save }: { k: ListKey; st: Settings; readOnly: boolean; onClose: () => void; save: (fn: (x: Settings) => void) => void }) {
  const { toast } = useBook()
  const title: Record<ListKey, [string, string]> = {
    cats: ['Trip expense heads', 'டிரிப் செலவு வகை'], biz: ['Business expense heads', 'பிசினஸ் செலவு வகை'], pay: ['Payment ways', 'பணம் வந்த வழி'],
    office: ['Office check items', 'ஆபிஸ் செக்'], banks: ['Bank accounts and wallets', 'பேங்க் / வாலட்'],
  }
  const [items, setItems] = useState<(Item & { hide?: boolean })[]>(() =>
    k === 'cats' ? CATS.map((c) => ({ k: c.k, en: c.en, ta: c.ta, hide: !!st.catNames[c.k]?.hide }))
      : k === 'pay' ? PMODES.map((m) => ({ k: m[0], en: m[1], ta: m[2] }))
        : k === 'office' ? st.officeChecks.map((x) => ({ ...x }))
          : k === 'biz' ? st.bizHeads.map((x) => ({ ...x }))
            : st.banks.map((b, i) => ({ k: String(i), en: b, ta: '' })))
  const fixed = k === 'cats' || k === 'pay'
  const upd = (i: number, f: 'en' | 'ta' | 'hide', v: string | boolean) => setItems((l) => l.map((x, j) => (j === i ? { ...x, [f]: v } : x)))
  const apply = () => {
    const clean = items.filter((x) => x.en.trim())
    save((x) => {
      if (k === 'cats') x.catNames = Object.fromEntries(clean.map((c) => [c.k, { en: c.en.trim(), ta: c.ta.trim(), hide: !!c.hide }]))
      else if (k === 'pay') x.payNames = Object.fromEntries(clean.map((c) => [c.k, { en: c.en.trim(), ta: c.ta.trim() }]))
      else if (k === 'office') x.officeChecks = clean.slice(0, 15).map((c) => ({ k: c.k, en: c.en.trim(), ta: c.ta.trim() }))
      else if (k === 'biz') x.bizHeads = clean.map((c) => ({ k: c.k, en: c.en.trim(), ta: c.ta.trim() }))
      else x.banks = clean.map((c) => c.en.trim())
    })
    toast('Saved / சேவ் ஆனது')
    onClose()
  }
  return (
    <Modal label={title[k][0]} onClose={onClose} wide>
      <h3><B en={title[k][0]} ta={title[k][1]} /></h3>
      {k === 'office' && <p className="note"><B en="Ticks already on sheets stay with their item. Closed sheets are not changed." ta="க்ளோஸ் ஆன ஷீட் மாறாது." /></p>}
      {k === 'cats' && <p className="note"><B en="Rename a head, or hide it from “More expenses” on new sheets. Amounts already entered stay." ta="பெயர் மாற்றலாம் அல்லது மறைக்கலாம்." /></p>}
      <div className="led">
        {items.map((x, i) => (
          <div className="led-r" key={x.k}>
            <input value={x.en} readOnly={readOnly} onChange={(e) => upd(i, 'en', e.target.value)} aria-label="English" placeholder="English" />
            {k !== 'banks' && <input value={x.ta} readOnly={readOnly} onChange={(e) => upd(i, 'ta', e.target.value)} aria-label="Tamil" placeholder="தமிழ்" className="ta-in" />}
            {k === 'cats' && x.k !== 'diesel' && <label className="note"><input type="checkbox" disabled={readOnly} checked={!!x.hide} onChange={(e) => upd(i, 'hide', e.target.checked)} /> <B en="Hide" ta="மறை" /></label>}
            {!fixed && !readOnly && (
              <span className="led-a">
                {i > 0 && <button type="button" className="rowdel" aria-label="Move up" onClick={() => setItems((l) => { const c = [...l]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c })}>↑</button>}
                <button type="button" className="rowdel" aria-label="Remove" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>×</button>
              </span>
            )}
          </div>
        ))}
      </div>
      {!fixed && !readOnly && <button type="button" className="ghost" onClick={() => setItems((l) => [...l, { k: k === 'office' ? 'c' + uid() : uid(), en: '', ta: '' }])}>+ <B en="Add" ta="சேர்" /></button>}
      <div className="m-acts">
        <button type="button" className="ghost" onClick={onClose}><B en={readOnly ? 'Close' : 'Cancel'} ta="க்ளோஸ்" /></button>
        {!readOnly && <button type="button" className="btn" onClick={apply}><B en="Save" ta="சேவ்" /></button>}
      </div>
    </Modal>
  )
}

// ---------- people and access ----------
interface OfficeUser { _id: string; email: string; full_name: string; role: 'owner' | 'staff' | 'viewer'; is_active: boolean }

function People() {
  const { toast, can } = useBook()
  const [users, setUsers] = useState<OfficeUser[]>([])
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'staff' })
  const [inv, setInv] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch('/api/users')
    if (res.ok) setUsers((await res.json()).users)
  }, [])
  useEffect(() => { if (can.owner) load() }, [load, can.owner])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const res = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
    setBusy(false)
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setErr(res.status === 400 ? 'Enter a name, a valid email and a password of at least 8 characters.' : body.error || 'Could not add the login')
      return
    }
    setForm({ full_name: '', email: '', password: '', role: 'staff' })
    setInv(false)
    toast('Login added / சேர்க்கப்பட்டது')
    load()
  }
  const change = async (id: string, body: object) => {
    const res = await fetch(`/api/users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) { toast('Updated · applies at their next login / மாற்றப்பட்டது'); load() }
  }
  const rows: [string, string, string, string][] = [
    ['owner', 'Owner', 'everything, reopen closed sheets, delete', 'எல்லாம்'],
    ['staff', 'Office', 'enter and settle, cannot reopen or delete', 'போடலாம், செட்டில், க்ளோஸ் செய்யலாம்'],
    ['viewer', 'View only', 'see reports and sheets', 'பார்க்க மட்டும்'],
  ]
  return (
    <section className="panel">
      <h2><B en="People and access" ta="யார் பயன்படுத்தலாம்" /></h2>
      <ul className="set-l">
        {rows.map(([r, en, what, ta]) => (
          <li key={r}><span><b>{en}</b> · {what} <span className="ta">{ta}</span></span><b className="num">{can.owner ? users.filter((u) => u.role === r && u.is_active !== false).length : ''}</b></li>
        ))}
      </ul>
      {can.owner ? (
        <>
          <div className="tblwrap">
            <table>
              <thead><tr><th>Name<span className="ta">பெயர்</span></th><th>Login</th><th>Role<span className="ta">வேலை</span></th><th /></tr></thead>
              <tbody>{users.map((u) => (
                <tr key={u._id} className={u.is_active === false ? 'mute' : ''}>
                  <td>{u.full_name}</td><td>{u.email}</td>
                  <td>{u.role === 'owner' ? 'Owner' : (
                    <select value={u.role} onChange={(e) => change(u._id, { role: e.target.value })} aria-label="Role">
                      <option value="staff">{T('Office', 'ஆபிஸ்')}</option>
                      <option value="viewer">{T('View only', 'பார்க்க மட்டும்')}</option>
                    </select>
                  )}</td>
                  <td>{u.role !== 'owner' && <button type="button" className="link" onClick={() => change(u._id, { is_active: u.is_active === false })}>{u.is_active === false ? <B en="Turn on" ta="இயக்கு" /> : <B en="Turn off" ta="நிறுத்து" />}</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {inv ? (
            <form className="fixed" onSubmit={add} noValidate>
              <div className="f"><label htmlFor="u-n"><B en="Name" ta="பெயர்" /></label><input id="u-n" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
              <div className="f"><label htmlFor="u-e">Email</label><input id="u-e" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div className="f"><label htmlFor="u-p"><B en="Password" ta="பாஸ்வேர்ட்" /></label><input id="u-p" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              <div className="f"><label htmlFor="u-r"><B en="Role" ta="வேலை" /></label>
                <select id="u-r" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="staff">{T('Office', 'ஆபிஸ்')}</option>
                  <option value="viewer">{T('View only', 'பார்க்க மட்டும்')}</option>
                </select>
              </div>
              <div className="f" style={{ justifyContent: 'flex-end' }}><button className="btn" type="submit" disabled={busy}><B en="Add login" ta="சேர்" /></button></div>
            </form>
          ) : <div className="secfoot"><button type="button" className="ghost" onClick={() => setInv(true)}>+ <B en="Invite person" ta="ஆள் சேர்" /></button></div>}
          <div className="err" role="alert" style={{ padding: '0 16px 12px' }}>{err}</div>
        </>
      ) : <div className="note" style={{ padding: '0 18px 14px' }}><B en="Only the owner can add or change logins." ta="ஓனர் மட்டும் மாற்ற முடியும்." /></div>}
    </section>
  )
}

// ---------- backup and export ----------
function Backup() {
  const { book, replaceAll, toast, can, mutate, offline } = useBook()
  const router = useRouter()
  const [nightly, setNightly] = useState<{ on: boolean; backups: { at: string; sheets: number }[] } | null>(null)
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [pendingRestore, setPendingRestore] = useState<{ d: Record<string, unknown>; name: string } | null>(null)
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!can.owner) return
    fetch('/api/backup', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then(setNightly).catch(() => {})
  }, [can.owner])
  useEffect(() => { if (location.hash === '#backup') document.getElementById('backup')?.scrollIntoView() }, [])

  const read = (raw: string, name: string) => {
    try {
      const d = JSON.parse(raw)
      if (!Array.isArray(d.sheets)) throw new Error('no sheets')
      setPendingRestore({ d, name })
      setErr('')
    } catch {
      setErr(T('That is not a valid backup. Use the backup file (or text) from this app or the current app.', 'இது சரியான பேக்கப் இல்லை.'))
    }
  }
  const restore = async () => {
    if (!pendingRestore) return
    await replaceAll(migrate(pendingRestore.d))
    setPendingRestore(null)
    router.push('/dashboard')
    toast('Data restored / ரீஸ்டோர் ஆனது')
  }
  const fileJson = () => download(new Blob([JSON.stringify({ ...book, numbered: true })], { type: 'application/json' }), `palanimurugan-backup-${today()}.json`)
  const last = nightly?.backups?.[0]

  return (
    <section className="panel" id="backup">
      <h2><B en="Backup and export" ta="பேக்கப்" /></h2>
      <ul className="set-l">
        <li><span><B en="Online backup every night" ta="ஒவ்வொரு இரவும் ஆன்லைன் பேக்கப்" /></span>
          <b className={nightly?.on ? 'ok' : 'warn'}>{!can.owner ? '' : !nightly ? '…' : !nightly.on ? <B en="Not set up" ta="இன்னும் இல்லை" /> : last ? <>✓ On · last {(() => { const d = new Date(last.at); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}` })()}</> : <>✓ On · <B en="first one tonight" ta="இன்று இரவு" /></>}</b>
        </li>
        <li><span><B en="Works without internet, sends when back online" ta="இன்டர்நெட் இல்லாமலும் வேலை செய்யும்" /></span><b className={offline ? 'warn' : 'ok'}>{offline ? <B en="Offline now" ta="இப்போது இல்லை" /> : '✓ On'}</b></li>
      </ul>
      <div className="secfoot wrap">
        <button type="button" className="ghost" onClick={() => { download(xlsx(bookSheets(book)), `palanimurugan-${today()}.xlsx`); toast('Excel downloaded / டவுன்லோட் ஆனது') }}><B en="Download everything (Excel)" ta="எக்செல் டவுன்லோட்" /></button>
        <button type="button" className="ghost" onClick={fileJson}><B en="Download backup file" ta="பேக்கப் ஃபைல்" /></button>
        {can.owner && <>
          <button type="button" className="ghost" onClick={() => file.current?.click()}><B en="Restore from file" ta="ஃபைலில் இருந்து ரீஸ்டோர்" /></button>
          <button type="button" className="link" onClick={() => setPaste(!paste)}><B en="Paste backup text" ta="பேக்கப் பேஸ்ட்" /></button>
        </>}
        <input ref={file} type="file" accept=".json,application/json,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) read(await f.text(), f.name); e.target.value = '' }} />
      </div>
      {can.owner && nightly?.backups?.length ? (
        <details className="set-old"><summary><B en={`Nightly backups (${nightly.backups.length})`} ta="இரவு பேக்கப்" /></summary>
          <ul>{nightly.backups.map((b) => <li key={b.at}><a className="link" href={`/api/backup?at=${encodeURIComponent(b.at)}`}>{new Date(b.at).toLocaleString('en-IN')}</a> <span className="note">· {b.sheets} sheets</span></li>)}</ul>
        </details>
      ) : null}
      {paste && (
        <div className="set-b">
          <p className="note"><B en="Paste a backup copied from the current app (or this one) and press Check." ta="இங்கே பேஸ்ட் செய்து Check அழுத்தவும்." /></p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Backup text" rows={5} />
          <div className="actions">
            <button type="button" className="ghost" onClick={() => read(text, 'pasted text')}><B en="Check" ta="செக்" /></button>
            <button type="button" className="link" onClick={() => navigator.clipboard?.writeText(JSON.stringify({ ...book, numbered: true })).then(() => toast('Backup copied / பேக்கப் காப்பி ஆனது'))}><B en="Copy backup" ta="பேக்கப் காப்பி" /></button>
          </div>
        </div>
      )}
      <div className="err" role="alert" style={{ padding: '0 18px' }}>{err}</div>
      {can.owner && (
        <div className="secfoot">
          <ConfirmButton onConfirm={() => { mutate((b) => { b.sheets = b.sheets.filter((s) => s.closed) }); toast('Open sheets deleted / டெலீட் ஆனது') }}>
            <B en="Delete all open trip sheets" ta="எல்லா ஓப்பன் ஷீட்டும் டெலீட்" />
          </ConfirmButton>
          <span className="note"><B en="Closed sheets are kept." ta="க்ளோஸ் ஆன ஷீட் இருக்கும்." /></span>
        </div>
      )}
      {pendingRestore && (
        <Modal label="Restore" onClose={() => setPendingRestore(null)}>
          <h3><B en="Replace everything?" ta="எல்லாம் மாற்றவா?" /></h3>
          <p className="note"><B en={`${pendingRestore.name}: ${(pendingRestore.d.sheets as unknown[]).length} trip sheets. Restore replaces everything in the book (download a backup first if unsure).`} ta="ரீஸ்டோர் செய்தால் இப்போதைய கணக்கு எல்லாம் மாறும்." /></p>
          <div className="m-acts">
            <button type="button" className="ghost" onClick={() => setPendingRestore(null)}><B en="Cancel" ta="கேன்சல்" /></button>
            <button type="button" className="btn" onClick={restore}><B en="Yes, replace" ta="ஆம், மாற்று" /></button>
          </div>
        </Modal>
      )}
    </section>
  )
}
