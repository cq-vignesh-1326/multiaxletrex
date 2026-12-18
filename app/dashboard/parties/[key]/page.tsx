'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { PMODES } from '@/lib/convoy/constants'
import { fmtD, fmtDate, inr, MON, num, T, today, uid } from '@/lib/convoy/format'
import { parties, statementText } from '@/lib/convoy/parties'
import { wayShort } from '@/lib/convoy/settings'
import type { PayMode } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { RentPop } from '@/components/convoy/Cards'
import { DateInput } from '@/components/convoy/inputs'
import { B, Modal } from '@/components/convoy/ui'
import { PartyForm } from '@/components/convoy/PartyForm'

export default function PartyPage({ params }: { params: { key: string } }) {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const key = decodeURIComponent(params.key)
  const a = parties(book).find((p) => p.key === key)
  const [only, setOnly] = useState(false)
  const [pay, setPay] = useState(false)
  const [edit, setEdit] = useState(false)
  if (!a) {
    return <div className="panel empty"><B en="This party was not found." ta="பார்ட்டி இல்லை." /> <button className="link" onClick={() => router.push('/dashboard/parties')}>← <B en="All parties" ta="எல்லா பார்ட்டி" /></button></div>
  }
  const rows = a.loads.filter((l) => !only || l.due)
  const since = a.since ? `${MON[+a.since.slice(5, 7) - 1]} ${a.since.slice(0, 4)}` : ''
  const send = () => {
    const text = statementText(a, inr, fmtDate)
    const digits = (a.rec?.phone || '').replace(/\D/g, '')
    if (digits) window.open(`https://wa.me/${digits.length === 10 ? '91' + digits : digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
    else navigator.clipboard?.writeText(text).then(() => toast('No phone saved — statement copied, paste it in WhatsApp / காப்பி ஆனது', 4000))
  }
  const ways = [...a.ways].map(wayShort).join(', ')
  return (
    <>
      <button type="button" className="link back" onClick={() => router.push('/dashboard/parties')}>← <B en="All parties" ta="எல்லா பார்ட்டி" /></button>
      <header className="top">
        <div>
          <h1>{a.name}</h1>
          <div className="sub">{[a.rec?.place, a.rec?.phone, since ? `party since ${since}` : '', a.rec?.gst ? `GST ${a.rec.gst}` : ''].filter(Boolean).join(' · ') || <B en="No details yet" ta="விவரம் இல்லை" />}
            {can.edit && <> · <button type="button" className="link" onClick={() => setEdit(true)}><B en="Edit details" ta="மாற்று" /></button></>}</div>
        </div>
        <div className="actions">
          <button type="button" className="ghost" onClick={send}><B en="Send statement on WhatsApp" ta="WhatsApp-ல் அனுப்பு" /></button>
          {can.edit && a.due > 0 && <button type="button" className="btn" onClick={() => setPay(true)}>+ <B en="Payment received" ta="பணம் வந்தது" /></button>}
        </div>
      </header>
      <section className="kpis">
        <div className="kpi"><span className="kt"><B en="Total rent" ta="மொத்த வாடகை" /></span><span className="val c-green">{inr(a.rent)}</span><span className="note">{a.loads.length} <B en="loads" ta="லோடு" /></span></div>
        <div className="kpi"><span className="kt"><B en="Received" ta="வந்தது" /></span><span className="val">{inr(a.got)}</span><span className="note">{ways || '—'}</span></div>
        <div className={`kpi ${a.due ? 'k-warn' : ''}`}><span className="kt"><B en="Pending" ta="பெண்டிங்" /></span>{a.due ? <span className="val c-orange">{inr(a.due)}</span> : <span className="val ok">✓</span>}<span className="note">{a.due ? <B en={`Oldest ${a.oldest} days`} ta="பழையது" /> : <B en="Nothing due" ta="பெண்டிங் இல்லை" />}</span></div>
        <div className="kpi"><span className="kt"><B en="Usually pays in" ta="பொதுவாக" /></span><span className="val c-blue">{a.usual != null ? <B en={`${a.usual} days`} ta="நாள்" /> : '—'}</span><span className="note"><B en="after the load date" ta="லோடு தேதியிலிருந்து" /></span></div>
      </section>
      <section className="panel">
        <h2><B en="Loads and payments" ta="லோடு / பணம்" />
          <span className="chips" style={{ marginLeft: 'auto' }}>
            <button type="button" className={!only ? 'on' : ''} onClick={() => setOnly(false)}><B en="All" ta="எல்லாம்" /> <b>{a.loads.length}</b></button>
            <button type="button" className={only ? 'on' : ''} onClick={() => setOnly(true)}><B en="Pending" ta="பெண்டிங்" /> <b>{a.loads.filter((l) => l.due).length}</b></button>
          </span>
        </h2>
        <div className="tblwrap">
          <table className="party-t">
            <thead><tr><th>Date<span className="ta">தேதி</span></th><th>Sheet<span className="ta">ஷீட்</span></th><th>Route<span className="ta">வழி</span></th><th className="num">Rent<span className="ta">வாடகை</span></th><th className="num">Received<span className="ta">வந்தது</span></th><th>Status<span className="ta">நிலை</span></th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.sheet.id + l.i}>
                  <td>{fmtD(l.date)}</td>
                  <td><button type="button" className="link mono" onClick={() => router.push(`/dashboard/sheets/${l.sheet.id}`)}>{l.sheet.no || l.sheet.vehicle || '—'}</button></td>
                  <td>{l.load.from || '—'} → {l.load.to || '—'}</td>
                  <td className="num">{inr(l.rent)}</td>
                  <td className="num"><RentPop s={l.sheet} load={l.i}><span>{inr(l.got)}</span></RentPop></td>
                  <td>{l.due ? <span className="pill warn"><B en={`Due ${inr(l.due)} · ${l.days} days`} ta="பெண்டிங்" /></span>
                    : l.got > l.rent ? <span className="pill info"><B en={`Extra ${inr(l.got - l.rent)}`} ta="கூடுதல்" /></span>
                      : <span className="pill settled">✓ <B en="Paid" ta="வந்தாச்சு" /></span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <td colSpan={3}><B en="Total" ta="மொத்தம்" /></td>
              <td className="num">{inr(rows.reduce((x, l) => x + l.rent, 0))}</td>
              <td className="num">{inr(rows.reduce((x, l) => x + l.got, 0))}</td>
              <td>{a.due ? <b className="warn"><B en={`${inr(a.due)} pending`} ta="பெண்டிங்" /></b> : <span className="ok">✓</span>}</td>
            </tr></tfoot>
          </table>
        </div>
      </section>
      {pay && <PayForm loads={a.loads.filter((l) => l.due && !l.sheet.closed)} onClose={() => setPay(false)} onSave={(li, p) => {
        mutate(() => { const l = li.sheet.loads[li.i]; l.payments = l.payments || []; l.payments.push(p) })
        toast(`Payment saved on sheet ${li.sheet.no || ''} / சேவ் ஆனது`)
        setPay(false)
      }} />}
      {edit && <PartyForm init={{ name: a.name, place: a.rec?.place || '', phone: a.rec?.phone || '', gst: a.rec?.gst || '' }} onClose={() => setEdit(false)} onSave={(v) => {
        mutate((b) => {
          const rec = b.parties.find((p) => p.id === a.rec?.id)
          if (rec) Object.assign(rec, v)
          else b.parties.push({ id: uid(), ...v })
          // a new spelling of the name reaches every load
          if (v.name !== a.name) b.sheets.forEach((s) => s.loads.forEach((l) => { if (l.party && l.party.trim().toLowerCase() === a.key) l.party = v.name }))
        })
        setEdit(false)
        toast('Saved / சேவ் ஆனது')
        if (v.name.toLowerCase() !== a.key) router.replace(`/dashboard/parties/${encodeURIComponent(v.name.trim().replace(/\s+/g, ' ').toLowerCase())}`)
      }} />}
    </>
  )
}

type PL = ReturnType<typeof parties>[number]['loads'][number]
function PayForm({ loads, onClose, onSave }: { loads: PL[]; onClose: () => void; onSave: (l: PL, p: { date: string; mode: PayMode; amount: number; note: string }) => void }) {
  const [li, setLi] = useState(0)
  const [date, setDate] = useState(today())
  const [mode, setMode] = useState<PayMode>('account')
  const [amount, setAmount] = useState(String(loads[0]?.due || ''))
  const [note, setNote] = useState('')
  const l = loads[li]
  return (
    <Modal label="Payment received" onClose={onClose}>
      <h3><B en="Payment received" ta="பணம் வந்தது" /></h3>
      <p className="note"><B en="Saved on the trip sheet's load — the same payment shows in both places." ta="டிரிப் ஷீட்டில் சேவ் ஆகும்." /></p>
      {!loads.length ? <div className="note"><B en="No open load is waiting for rent." ta="பெண்டிங் லோடு இல்லை." /></div> : <>
        <div className="f"><label htmlFor="pp-l"><B en="Load" ta="லோடு" /></label>
          <select id="pp-l" value={li} onChange={(e) => { setLi(+e.target.value); setAmount(String(loads[+e.target.value].due)) }}>
            {loads.map((x, i) => <option key={i} value={i}>{`${x.sheet.no || x.sheet.vehicle} · L${x.i + 1} · ${x.load.from || '—'} → ${x.load.to || '—'} · due ${inr(x.due)}`}</option>)}
          </select>
        </div>
        <div className="f"><label htmlFor="pp-d"><B en="Date" ta="தேதி" /></label><DateInput id="pp-d" value={date} onChange={setDate} label="Payment date" /></div>
        <div className="f"><label htmlFor="pp-m"><B en="Way" ta="எப்படி வந்தது" /></label>
          <select id="pp-m" value={mode} onChange={(e) => setMode(e.target.value as PayMode)}>{PMODES.map((m) => <option key={m[0]} value={m[0]}>{T(m[1], m[2])}</option>)}</select>
        </div>
        <div className="f"><label htmlFor="pp-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="pp-a" className="n big-n" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="f"><label htmlFor="pp-n"><B en="Remark (cheque no., bank…)" ta="குறிப்பு" /></label><input id="pp-n" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </>}
      <div className="m-acts">
        <button type="button" className="ghost" onClick={onClose}><B en="Cancel" ta="கேன்சல்" /></button>
        {l && <button type="button" className="btn" disabled={!num(amount)} onClick={() => onSave(l, { date, mode, amount: num(amount), note: note.trim() })}><B en="Save" ta="சேவ்" /></button>}
      </div>
    </Modal>
  )
}
