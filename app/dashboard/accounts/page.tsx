'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { monthLines, type DayLine } from '@/lib/convoy/accounts'
import { fmtD, inr, MON, num, T, today, uid } from '@/lib/convoy/format'
import { INCOME_HEADS, settingsOf } from '@/lib/convoy/settings'
import type { Entry } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { B, ConfirmButton, Head, Modal, Photos, Plate } from '@/components/convoy/ui'

const shift = (ym: string, d: number) => { const t = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}` }
const monName = (ym: string) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`

/** Accounts: trip profit in (one line per closed sheet), business costs out, other income. */
export default function AccountsPage() {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const st = settingsOf(book)
  const [ym, setYm] = useState(today().slice(0, 7))
  const [f, setF] = useState<'all' | 'in' | 'out'>('all')
  const [head, setHead] = useState('')
  const [truck, setTruck] = useState('')
  const [form, setForm] = useState<Entry | null>(null)
  const heads = [...st.bizHeads, ...INCOME_HEADS]
  const headName = (k: string) => heads.find((h) => h.k === k)?.en || k
  const all = monthLines(book, ym, headName)
  const lines = all.filter((l) => (f === 'all' || (f === 'in' ? l.amtIn : l.amtOut)) && (!head || l.head === head) && (!truck || l.vehicle === truck))
  const tin = all.reduce((a, l) => a + l.amtIn, 0)
  const tout = all.reduce((a, l) => a + l.amtOut, 0)
  const trips = all.filter((l) => l.sheetId)
  const byHead = Object.entries(all.filter((l) => l.amtOut && !l.sheetId).reduce((m, l) => { m[l.head] = (m[l.head] || 0) + l.amtOut; return m }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])
  const mx = Math.max(1, ...byHead.map((x) => x[1]))
  const regs = book.vehicles.map((v) => v.reg)
  const blank = (dir: Entry['dir']): Entry => ({ id: uid(), date: today().slice(0, 7) === ym ? today() : ym + '-01', dir, head: dir === 'out' ? st.bizHeads[0]?.k || 'other' : INCOME_HEADS[0].k, amount: '', from: 'Cash', vehicle: '', note: '', repeat: false, until: '', photos: [] })
  const open = (l: DayLine) => {
    if (l.sheetId) router.push(`/dashboard/sheets/${l.sheetId}`)
    else if (l.entry) setForm({ ...l.entry })
  }

  return (
    <>
      <Head title={<B en="Accounts" ta="கணக்கு புத்தகம்" />} sub={<B en="Trip profit comes in by itself when a sheet is closed; business costs go out" ta="ஷீட் மூடினால் லாபம் தானாக வரும்" />}>
        <span className="mon-nav">
          <button type="button" className="ghost" aria-label="Previous month" onClick={() => setYm(shift(ym, -1))}>‹</button>
          <b>{monName(ym)}</b>
          <button type="button" className="ghost" aria-label="Next month" onClick={() => setYm(shift(ym, 1))}>›</button>
        </span>
        {can.edit && <>
          <button type="button" className="ghost" onClick={() => setForm(blank('in'))}>+ <B en="Income" ta="வரவு" /></button>
          <button type="button" className="btn" onClick={() => setForm(blank('out'))}>+ <B en="Expense" ta="செலவு" /></button>
        </>}
      </Head>
      <section className="kpis k3">
        <div className="kpi"><span className="kt"><B en="Income" ta="வரவு" /></span><span className="val c-green">{inr(tin)}</span><span className="note"><B en={`${trips.length} closed trip sheets${all.some((l) => l.amtIn && !l.sheetId) ? ' + other' : ''}`} ta="மூடிய ஷீட்" /></span></div>
        <div className="kpi"><span className="kt"><B en="Expense" ta="செலவு" /></span><span className="val c-red">{inr(tout)}</span><span className="note">{byHead.slice(0, 3).map(([h, v]) => `${h} ${inr(v)}`).join(' · ') || '—'}</span></div>
        <div className="kpi"><span className="kt"><B en="Net" ta="நிகர லாபம்" /></span><span className={`val ${tin - tout < 0 ? 'bad' : 'c-blue'}`}>{inr(tin - tout)}</span><span className="note"><B en="income − expense" ta="வரவு − செலவு" /></span></div>
      </section>
      <section className="ov-grid">
        <div className="panel">
          <h2><B en="Day book" ta="தினசரி கணக்கு" /></h2>
          <div className="filters in-panel">
            <div className="chips">
              {([['all', 'All', 'எல்லாம்'], ['in', 'Income', 'வரவு'], ['out', 'Expense', 'செலவு']] as const).map(([k, en, ta]) => (
                <button key={k} type="button" className={f === k ? 'on' : ''} onClick={() => setF(k)}>{en} <span className="ta">{ta}</span></button>
              ))}
            </div>
            <select value={head} onChange={(e) => setHead(e.target.value)} aria-label="Head">
              <option value="">{T('All heads', 'எல்லா வகை')}</option>
              {[...new Set(all.map((l) => l.head))].map((h) => <option key={h}>{h}</option>)}
            </select>
            <select value={truck} onChange={(e) => setTruck(e.target.value)} aria-label="Truck">
              <option value="">{T('All trucks', 'எல்லா வண்டியும்')}</option>
              {regs.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          {!lines.length ? <div className="empty"><B en={`Nothing in ${monName(ym)}.`} ta="இந்த மாதம் எதுவும் இல்லை." /></div> : (
            <div className="tblwrap">
              <table className="day-t">
                <thead><tr><th>Date<span className="ta">தேதி</span></th><th>Details<span className="ta">விவரம்</span></th><th>Head<span className="ta">வகை</span></th><th>Truck<span className="ta">வண்டி</span></th><th className="num">In<span className="ta">வரவு</span></th><th className="num">Out<span className="ta">செலவு</span></th></tr></thead>
                <tbody>{lines.map((l) => (
                  <tr key={l.key} className="click" onClick={() => open(l)}>
                    <td>{fmtD(l.date)}</td>
                    <td><b>{l.details}</b>{l.sub && <span className="note"> · {l.sub}</span>}{l.entry?.photos?.length ? ' 📷' : ''}</td>
                    <td>{l.sheetId ? <span className="pill settled"><B en="Trip profit" ta="டிரிப் லாபம்" /></span> : l.head}</td>
                    <td>{l.vehicle ? <Plate reg={l.vehicle} /> : '—'}</td>
                    <td className="num c-green">{l.amtIn ? inr(l.amtIn) : ''}</td>
                    <td className="num c-red">{l.amtOut ? inr(l.amtOut) : ''}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={4}><B en="Total" ta="மொத்தம்" /></td><td className="num c-green">{inr(lines.reduce((a, l) => a + l.amtIn, 0))}</td><td className="num c-red">{inr(lines.reduce((a, l) => a + l.amtOut, 0))}</td></tr></tfoot>
              </table>
            </div>
          )}
        </div>
        <div className="panel s-red">
          <h2><B en="Where money went" ta="பணம் எங்கே போனது" /></h2>
          <div className="bars">
            {byHead.length ? byHead.map(([h, v]) => (
              <div className="barrow" key={h}><span>{h}</span><div className="track"><span style={{ width: `${(v / mx) * 100}%` }} /></div><span className="num">{inr(v)}</span></div>
            )) : <div className="note"><B en="No business expenses this month." ta="செலவு இல்லை." /></div>}
          </div>
          <div className="note" style={{ padding: '0 18px 14px' }}><B en="Trip costs (diesel, toll, bata…) are already inside each sheet's profit." ta="டிரிப் செலவு ஷீட் லாபத்தில் உள்ளது." /></div>
        </div>
      </section>
      {form && <EntryForm init={form} regs={regs} readOnly={!can.edit} isNew={!book.entries.some((e) => e.id === form.id)}
        onClose={() => setForm(null)}
        onDelete={() => { mutate((b) => { b.entries = b.entries.filter((e) => e.id !== form.id) }); setForm(null); toast('Deleted / நீக்கப்பட்டது') }}
        onSave={(v) => { mutate((b) => { const i = b.entries.findIndex((e) => e.id === v.id); if (i >= 0) b.entries[i] = v; else b.entries.push(v) }); setForm(null); toast('Saved / சேவ் ஆனது') }} />}
    </>
  )
}

function EntryForm({ init, regs, readOnly, isNew, onClose, onSave, onDelete }: { init: Entry; regs: string[]; readOnly: boolean; isNew: boolean; onClose: () => void; onSave: (v: Entry) => void; onDelete: () => void }) {
  const { book } = useBook()
  const st = settingsOf(book)
  const [v, setV] = useState<Entry>(init)
  const out = v.dir === 'out'
  const heads = out ? st.bizHeads : INCOME_HEADS
  const froms = ['Cash', ...st.banks]
  return (
    <Modal label={out ? 'Expense' : 'Income'} onClose={onClose}>
      <h3>{out ? <B en="Business expense" ta="பிசினஸ் செலவு" /> : <B en="Other income" ta="இதர வரவு" />}</h3>
      <div className="f"><label htmlFor="en-d"><B en="Date" ta="தேதி" /></label><DateInput id="en-d" value={v.date} onChange={(d) => setV({ ...v, date: d })} label="Date" /></div>
      <div className="f"><label htmlFor="en-h"><B en="Head" ta="வகை" /></label>
        <select id="en-h" disabled={readOnly} value={v.head} onChange={(e) => setV({ ...v, head: e.target.value })}>
          {heads.map((h) => <option key={h.k} value={h.k}>{T(h.en, h.ta)}</option>)}
          {!heads.some((h) => h.k === v.head) && <option value={v.head}>{v.head}</option>}
        </select></div>
      <div className="f"><label htmlFor="en-a"><B en="Amount" ta="தொகை" /></label><input id="en-a" className="n big-n" inputMode="decimal" readOnly={readOnly} value={String(v.amount ?? '')} onChange={(e) => setV({ ...v, amount: e.target.value })} /></div>
      <div className="f"><label htmlFor="en-f"><B en={out ? 'Paid from' : 'Received in'} ta={out ? 'எதிலிருந்து' : 'எதில் வந்தது'} /></label>
        <select id="en-f" disabled={readOnly} value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })}>
          {froms.map((x) => <option key={x}>{x}</option>)}{!froms.includes(v.from) && <option>{v.from}</option>}
        </select></div>
      <div className="f"><label htmlFor="en-v"><B en="Truck (optional)" ta="வண்டி" /></label>
        <select id="en-v" disabled={readOnly} value={v.vehicle} onChange={(e) => setV({ ...v, vehicle: e.target.value })}>
          <option value="">{T('Whole business', 'பொது')}</option>{regs.map((r) => <option key={r}>{r}</option>)}
        </select></div>
      <div className="f"><label htmlFor="en-n"><B en="Details" ta="விவரம்" /></label><input id="en-n" readOnly={readOnly} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></div>
      {out && <div className="f"><label><input type="checkbox" disabled={readOnly} checked={!!v.repeat} onChange={(e) => setV({ ...v, repeat: e.target.checked })} /> <B en="Repeats every month (EMI)" ta="ஒவ்வொரு மாதமும் (EMI)" /></label>
        {v.repeat && <label className="note"><B en="Last month (blank = keeps going)" ta="கடைசி மாதம்" /> <input type="month" readOnly={readOnly} value={v.until || ''} onChange={(e) => setV({ ...v, until: e.target.value })} /></label>}</div>}
      <div className="f"><span className="note"><B en="Bill photo" ta="பில் போட்டோ" /></span><Photos ids={v.photos} onChange={(p) => setV({ ...v, photos: p })} readOnly={readOnly} /></div>
      <div className="m-acts">
        {!readOnly && !isNew && <ConfirmButton onConfirm={onDelete}><B en="Delete" ta="நீக்கு" /></ConfirmButton>}
        <button type="button" className="ghost" onClick={onClose}><B en={readOnly ? 'Close' : 'Cancel'} ta="மூடு" /></button>
        {!readOnly && <button type="button" className="btn" disabled={!num(v.amount) || !v.date} onClick={() => onSave({ ...v, amount: num(v.amount) })}><B en="Save" ta="சேவ்" /></button>}
      </div>
    </Modal>
  )
}
