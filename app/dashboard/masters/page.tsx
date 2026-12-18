'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { vPrefix } from '@/lib/convoy/calc'
import { LEDGER_TYPES } from '@/lib/convoy/constants'
import { driverAccount } from '@/lib/convoy/drivers'
import { fmtD, fmtDate, inr, nf, num, T, today, uid } from '@/lib/convoy/format'
import { avgMileage, daysTo, odometer, PAPER_KINDS, paperOf, paperState } from '@/lib/convoy/fleet'
import { settingsOf } from '@/lib/convoy/settings'
import type { Book, LedgerType } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { QuickAdd, type QuickKind } from '@/components/convoy/QuickAdd'
import { BalChip } from '@/components/convoy/Cards'
import { B, Head, Modal } from '@/components/convoy/ui'

const uses = (book: Book, kind: 'vehicle' | 'person', val: string) =>
  kind === 'vehicle'
    ? book.sheets.filter((s) => s.vehicle === val).length
    : book.sheets.filter((s) => [s.driver, s.driver2, s.cleaner].includes(val)).length + book.ledger.filter((e) => e.driver === val).length

export default function MastersPage() {
  const { book, mutate, toast, can } = useBook()
  const [err, setErr] = useState('')
  const [quick, setQuick] = useState<QuickKind | null>(null)
  const [drv, setDrv] = useState<string | null>(null)
  const st = settingsOf(book)
  const ro = !can.edit

  // Search and Overview open a driver's ledger with ?driver=
  useEffect(() => {
    const d = new URLSearchParams(location.search).get('driver')
    if (d) setDrv(d)
  }, [])

  /** Saves a field when the user leaves it; names and numbers must stay unique and renames reach old sheets. */
  const commit = (list: 'people' | 'vehicles', i: number, field: string, input: HTMLInputElement | HTMLSelectElement) => {
    const item = book[list][i] as unknown as Record<string, string>
    const old = item[field]
    let v = input.value.trim()
    if (field === 'reg') v = v.toUpperCase()
    if (v === old) return
    if (field === 'name' || field === 'reg') {
      if (!v) { input.value = old; setErr('Name cannot be empty / பெயர் காலியாக இருக்கக்கூடாது'); return }
      const dup = (book[list] as unknown as Record<string, string>[]).some((x, j) => j !== i && (x.name || x.reg).toLowerCase() === v.toLowerCase())
      if (dup) { input.value = old; setErr(`${v} is already in the list / ஏற்கனவே உள்ளது`); return }
    }
    mutate((b) => {
      if (field === 'name') {
        b.sheets.forEach((s) => (['driver', 'driver2', 'cleaner'] as const).forEach((k) => { if (s[k] === old) s[k] = v }))
        b.ledger.forEach((x) => { if (x.driver === old) x.driver = v })
      } else if (field === 'reg') {
        b.sheets.forEach((s) => { if (s.vehicle === old) s.vehicle = v })
        b.papers.forEach((p) => { if (p.vehicle === old) p.vehicle = v })
        b.services.forEach((p) => { if (p.vehicle === old) p.vehicle = v })
        b.entries.forEach((p) => { if (p.vehicle === old) p.vehicle = v })
      }
      ;(b[list][i] as unknown as Record<string, string>)[field] = v
    })
    setErr('')
    toast('Updated / மாற்றப்பட்டது')
  }
  const remove = (list: 'people' | 'vehicles', i: number) => {
    const it = book[list][i] as unknown as Record<string, string>
    const name = it.name || it.reg
    const n = uses(book, list === 'vehicles' ? 'vehicle' : 'person', name)
    if (n) { setErr(`${name} is used on ${n} sheet(s) or entries, so it can't be removed. Rename it instead. / ஷீட்டில் பயன்படுகிறது, நீக்க முடியாது.`); return }
    mutate((b) => { b[list].splice(i, 1) })
    toast('Removed / டெலீட் ஆனது')
  }

  return (
    <>
      <Head
        title={<B en="Drivers & vehicles" ta="டிரைவர் & வண்டி" />}
        sub={<B en="These lists feed the dropdowns on every trip sheet. Renaming here updates old sheets too." ta="இங்கே உள்ள பெயர்கள் ஷீட்டில் தேர்வு செய்ய வரும். பெயர் மாற்றினால் பழைய ஷீட்டும் மாறும்." />}
      />
      <section className="panel">
        <h2><B en="Drivers and cleaners" ta="டிரைவர் / கிளீனர்" /> <span className="meta">{book.people.length}</span></h2>
        <div className="tblwrap">
          <table className="m-t">
            <thead><tr><th>Name<span className="ta">பெயர்</span></th><th>Phone<span className="ta">போன்</span></th><th>Role<span className="ta">வேலை</span></th><th>Licence valid until<span className="ta">லைசென்ஸ்</span></th><th className="num">Trips<span className="ta">டிரிப்</span></th><th>Balance across trips<span className="ta">மொத்த பெண்டிங்</span></th><th /></tr></thead>
            <tbody>
              {book.people.map((p, i) => {
                const acc = p.role === 'driver' ? driverAccount(p.name, book) : null
                const ld = p.licence ? daysTo(p.licence) : null
                return (
                  <tr key={`${p.id}:${p.name}:${p.phone}`}>
                    <td><input defaultValue={p.name} readOnly={ro} aria-label="Name" onBlur={(e) => commit('people', i, 'name', e.target)} /></td>
                    <td><input defaultValue={p.phone} readOnly={ro} placeholder={T('Phone', 'போன்')} inputMode="tel" aria-label="Phone" onBlur={(e) => commit('people', i, 'phone', e.target)} /></td>
                    <td><select value={p.role} disabled={ro} aria-label="Role" onChange={(e) => commit('people', i, 'role', e.target)}>
                      <option value="driver">{T('Driver', 'டிரைவர்')}</option><option value="cleaner">{T('Cleaner', 'கிளீனர்')}</option>
                    </select></td>
                    <td className={ld != null && ld < 0 ? 'bad' : ld != null && ld <= 60 ? 'warn' : ''}>
                      {ro ? fmtDate(p.licence) || '—' : <DateInput value={p.licence || ''} label="Licence valid until" onChange={(d) => mutate((b) => { b.people[i].licence = d })} />}
                    </td>
                    <td className="num">{acc ? acc.trips : uses(book, 'person', p.name)}</td>
                    <td>{acc ? <button type="button" className="link" onClick={() => setDrv(p.name)}><BalChip v={acc.balance} /></button> : '—'}</td>
                    <td className="row-a">
                      {acc && <button type="button" className="link" onClick={() => setDrv(p.name)}><B en="Ledger" ta="கணக்கு" /></button>}
                      {!ro && <button type="button" className="rowdel" onClick={() => remove('people', i)} aria-label="Remove">×</button>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!book.people.length && <div className="empty"><B en="No drivers yet." ta="டிரைவர் இல்லை." /></div>}
        </div>
        {!ro && <div className="secfoot">
          <button type="button" className="btn" onClick={() => setQuick('driver')}><B en="Add driver" ta="டிரைவர் சேர்" /></button>
          <button type="button" className="ghost" onClick={() => setQuick('cleaner')}><B en="Add cleaner" ta="கிளீனர் சேர்" /></button>
        </div>}
      </section>

      <section className="panel">
        <h2><B en="Vehicles" ta="வண்டிகள்" /> <span className="meta">{book.vehicles.length}</span></h2>
        <div className="tblwrap">
          <table className="m-t">
            <thead><tr><th>Plate<span className="ta">வண்டி எண்</span></th><th>Model<span className="ta">மாடல்</span></th><th>Sheet prefix<span className="ta">ஷீட் எண்</span></th><th className="num">Odometer<span className="ta">கி.மீ</span></th><th className="num">Average km/L<span className="ta">மைலேஜ்</span></th><th>Papers<span className="ta">பேப்பர்</span></th><th /></tr></thead>
            <tbody>
              {book.vehicles.map((v, i) => {
                const ps = PAPER_KINDS.map(([k]) => paperState(paperOf(book.papers, v.reg, k)?.until, st.remind.papers))
                const bad = ps.filter((x) => x === 'expired').length
                const soon = ps.filter((x) => x === 'soon').length
                const none = ps.filter((x) => x === 'none').length
                const odo = odometer(v.reg, book.sheets)
                const kml = avgMileage(v.reg, book.sheets)
                return (
                  <tr key={`${v.id}:${v.reg}:${v.model}`}>
                    <td><input defaultValue={v.reg} readOnly={ro} aria-label="Vehicle number" onBlur={(e) => commit('vehicles', i, 'reg', e.target)} /></td>
                    <td><input defaultValue={v.model} readOnly={ro} placeholder={T('Make / model', 'மாடல்')} aria-label="Model" onBlur={(e) => commit('vehicles', i, 'model', e.target)} /></td>
                    <td className="mono">{vPrefix(v.reg)}_</td>
                    <td className="num">{odo ? nf(odo) : '—'}</td>
                    <td className="num">{kml ? kml.toFixed(2) : '—'}</td>
                    <td><a className={`pill ${bad ? 'bad' : soon ? 'warn' : none === 5 ? 'mute' : 'settled'}`} href="/dashboard/fleet">
                      {bad ? <B en={`${bad} expired`} ta="முடிந்தது" /> : soon ? <B en={`${soon} due soon`} ta="விரைவில்" /> : none === 5 ? <B en="Not entered" ta="போடவில்லை" /> : <>✓ <B en="OK" ta="சரி" /></>}
                    </a></td>
                    <td className="row-a">{!ro && <button type="button" className="rowdel" onClick={() => remove('vehicles', i)} aria-label="Remove">×</button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!book.vehicles.length && <div className="empty"><B en="No vehicles yet." ta="வண்டி இல்லை." /></div>}
        </div>
        {!ro && <div className="secfoot"><button type="button" className="btn" onClick={() => setQuick('vehicle')}><B en="Add vehicle" ta="வண்டி சேர்" /></button></div>}
      </section>
      <div className="err" role="alert">{err}</div>
      {quick && <QuickAdd kind={quick} onClose={() => setQuick(null)} />}
      {drv && <DriverLedger name={drv} onClose={() => setDrv(null)} />}
    </>
  )
}

/** One driver's account across trips: each sheet's result plus salary / paid / returned lines. */
function DriverLedger({ name, onClose }: { name: string; onClose: () => void }) {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const acc = driverAccount(name, book)
  const [add, setAdd] = useState(false)
  const [f, setF] = useState({ date: today(), type: 'paid' as LedgerType, amount: '', note: '' })
  return (
    <Modal label={`${name} ledger`} onClose={onClose} wide>
      <h3><B en={`${name} · driver ledger`} ta="டிரைவர் கணக்கு" /></h3>
      <p className="note"><B en={`${acc.trips} trips · balance across trips:`} ta="மொத்த பெண்டிங்" /> <BalChip v={acc.balance} /></p>
      <div className="tblwrap">
        <table>
          <thead><tr><th>Date<span className="ta">தேதி</span></th><th>What<span className="ta">விவரம்</span></th><th>Sheet<span className="ta">ஷீட்</span></th><th className="num">Amount<span className="ta">அமௌண்ட்</span></th><th className="num">Balance<span className="ta">பெண்டிங்</span></th></tr></thead>
          <tbody>
            {acc.rows.map((r, i) => (
              <tr key={i} className={r.open ? 'warn-row' : ''}>
                <td>{fmtD(r.date)}</td><td>{r.what}{r.note && <span className="note"> · {r.note}</span>}</td>
                <td>{r.sheet ? <button type="button" className="link mono" onClick={() => router.push(`/dashboard/sheets/${r.sheet!.id}`)}>{r.sheet.no || r.sheet.vehicle}</button> : '—'}</td>
                <td className="num">{r.amount ? inr(r.amount) : '—'}</td><td className="num"><b>{inr(r.bal)}</b></td>
              </tr>
            ))}
            {!acc.rows.length && <tr><td colSpan={5} className="note"><B en="No trips yet." ta="டிரிப் இல்லை." /></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="note"><B en="+ means the office owes the driver; − means the driver has to return money." ta="+ டிரைவருக்கு கொடுக்கணும்; − டிரைவர் திருப்பி தரணும்." /></p>
      {can.edit && (add ? (
        <div className="fixed">
          <div className="f"><label htmlFor="dl-d"><B en="Date" ta="தேதி" /></label><DateInput id="dl-d" value={f.date} onChange={(d) => setF({ ...f, date: d })} label="Date" /></div>
          <div className="f"><label htmlFor="dl-t"><B en="Type" ta="வகை" /></label>
            <select id="dl-t" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as LedgerType })}>{Object.entries(LEDGER_TYPES).map(([k, v]) => <option key={k} value={k}>{T(v[0], v[1])}</option>)}</select></div>
          <div className="f"><label htmlFor="dl-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="dl-a" className="n" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
          <div className="f"><label htmlFor="dl-n"><B en="Note" ta="குறிப்பு" /></label><input id="dl-n" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <div className="f" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" disabled={!num(f.amount)} onClick={() => {
            mutate((b) => { b.ledger.push({ id: uid(), driver: name, date: f.date, type: f.type, amount: num(f.amount), note: f.note.trim() }) })
            setF({ ...f, amount: '', note: '' }); setAdd(false); toast('Saved / சேவ் ஆனது')
          }}><B en="Save" ta="சேவ்" /></button></div>
        </div>
      ) : <button type="button" className="ghost" onClick={() => setAdd(true)}>+ <B en="Salary / paid / returned" ta="சம்பளம் / கொடுத்தது" /></button>)}
      <div className="m-acts"><button type="button" className="btn" onClick={onClose}><B en="Close" ta="க்ளோஸ்" /></button></div>
    </Modal>
  )
}
