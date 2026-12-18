'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ADJUST, monthLines, shiftYm, tillDate, totalsOf, type DayLine } from '@/lib/convoy/accounts'
import { fmtD, inr, MON, MON_TA, num, T, today, uid } from '@/lib/convoy/format'
import { INCOME_HEADS, settingsOf } from '@/lib/convoy/settings'
import type { Entry, EntryDir } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { B, ConfirmButton, Head, Photos, Plate } from '@/components/convoy/ui'

const monName = (ym: string) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)} / ${MON_TA[+ym.slice(5, 7) - 1]}`

/** The five kinds of entry; adjustment picks + (income) or − (expense). */
type Kind = 'out' | 'in' | 'own-in' | 'own-out' | 'adj'
const KINDS: [Kind, string, string][] = [
  ['out', '− Expense', 'செலவு'], ['in', '+ Other income', 'இதர வரவு'], ['own-in', 'Owner money in', 'ஓனர் பணம் போட்டது'],
  ['own-out', 'Owner took out', 'ஓனர் எடுத்தது'], ['adj', 'Adjustment ±', 'அட்ஜஸ்ட்மென்ட்'],
]
const kindOf = (e: Entry): Kind => (e.head === ADJUST ? 'adj' : e.dir)
type Filter = 'all' | 'trip' | 'exp' | 'own'

/** Accounts: trip profit in (one line per closed sheet), business costs out, other income, owner money in / out. */
export default function AccountsPage() {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const st = settingsOf(book)
  const [ym, setYm] = useState(today().slice(0, 7))
  const [truck, setTruck] = useState('')
  const [f, setF] = useState<Filter>('all')
  const heads = [...st.bizHeads, ...INCOME_HEADS]
  const headName = (k: string) => heads.find((h) => h.k === k)?.en || k
  const regs = [...new Set([...book.vehicles.map((v) => v.reg), ...book.sheets.map((s) => s.vehicle)].filter(Boolean))].sort()

  const all = monthLines(book, ym, headName, truck)
  const m = totalsOf(all)
  const lastYm = today().slice(0, 7) > ym ? today().slice(0, 7) : ym
  const { first, t } = tillDate(book, lastYm, headName, truck)
  const lines = all.filter((l) => f === 'all' || (f === 'trip' ? l.kind === 'trip' : f === 'exp' ? l.kind === 'out' : l.kind === 'own-in' || l.kind === 'own-out' || l.kind === 'adj'))
  const byHead = Object.entries(all.filter((l) => l.amtOut && l.kind !== 'trip').reduce((mm, l) => { mm[l.head] = (mm[l.head] || 0) + l.amtOut; return mm }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])
  const mx = Math.max(1, ...byHead.map((x) => x[1]))

  // ---------- add / edit form ----------
  const blank = (k: Kind = 'out'): Entry => ({
    id: uid(), date: today().slice(0, 7) === ym ? today() : ym + '-01', dir: k === 'adj' ? 'in' : k,
    head: k === 'adj' ? ADJUST : k === 'out' ? st.bizHeads[0]?.k || 'other' : k === 'in' ? INCOME_HEADS[0].k : k,
    amount: '', from: 'Cash', vehicle: truck, note: '', repeat: false, until: '', photos: [],
  })
  const [v, setV] = useState<Entry>(() => blank())
  const [editing, setEditing] = useState(false)
  const kind = kindOf(v)
  const setKind = (k: Kind) => { const b = blank(k); setV({ ...b, id: v.id, amount: v.amount, date: v.date, vehicle: v.vehicle, note: v.note, from: v.from }) }
  const reasonMissing = kind === 'adj' && !v.note.trim()
  const canSave = !!num(v.amount) && !!v.date && !reasonMissing
  const save = () => {
    if (!canSave) return
    const out: Entry = { ...v, amount: num(v.amount), repeat: kind === 'out' ? !!v.repeat : false, until: kind === 'out' ? v.until : '' }
    mutate((b) => { const i = b.entries.findIndex((e) => e.id === out.id); if (i >= 0) b.entries[i] = out; else b.entries.push(out) })
    toast(editing ? 'Changes saved / மாற்றம் சேவ் ஆனது' : 'Saved / சேவ் ஆனது')
    setEditing(false)
    setV(blank(kind))
  }
  const edit = (e: Entry) => { setV({ ...e, photos: e.photos || [] }); setEditing(true); document.getElementById('acc-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
  const cancel = () => { setEditing(false); setV(blank(kind)) }
  const remove = (e: Entry) => { mutate((b) => { b.entries = b.entries.filter((x) => x.id !== e.id) }); if (v.id === e.id) cancel(); toast('Deleted / டெலீட் ஆனது') }
  const froms = ['Cash', ...st.banks]
  const expHeads = st.bizHeads

  const short = t.net < 0 && t.inBiz < 0
  const truckName = truck || T('all trucks', 'எல்லா வண்டியும்')

  return (
    <>
      <Head title={<B en="Accounts" ta="வரவு செலவு கணக்கு" />} sub={<B en="Trip profit comes in by itself when a sheet is closed · business costs go out" ta="ஷீட் க்ளோஸ் செய்தால் லாபம் தானாக வரும் · வியாபார செலவு இங்கே" />}>
        <span className="mon-nav">
          <button type="button" className="ghost" aria-label="Previous month" onClick={() => setYm(shiftYm(ym, -1))}>‹</button>
          <b>{monName(ym)}</b>
          <button type="button" className="ghost" aria-label="Next month" onClick={() => setYm(shiftYm(ym, 1))}>›</button>
        </span>
      </Head>

      <div className="truck-pick" role="group" aria-label="Truck">
        <span className="note"><B en="Truck" ta="வண்டி" /></span>
        <button type="button" className={!truck ? 'on' : ''} aria-pressed={!truck} onClick={() => setTruck('')}><B en="Overall" ta="எல்லா வண்டியும்" /></button>
        {regs.map((r) => <button type="button" key={r} className={`mono${truck === r ? ' on' : ''}`} aria-pressed={truck === r} onClick={() => setTruck(r)}>{r}</button>)}
      </div>

      <section className="panel till">
        <div className="till-h">
          <b><B en="Till date" ta="இதுவரை மொத்தம்" /></b>
          <span className="note">Since {monName(first)} · {truckName}</span>
        </div>
        <div className="till-n">
          <div><span className="note"><B en="Income" ta="வரவு" /></span><b className="c-green">{inr(t.income)}</b></div>
          <div><span className="note"><B en="Expense" ta="செலவு" /></span><b className="c-red">{inr(t.expense)}</b></div>
          <div><span className="note"><B en="Net" ta="நிகர லாபம்" /></span><b className={t.net < 0 ? 'bad' : 'c-blue'}>{inr(t.net)}</b></div>
          <div><span className="note"><B en="Owner money in" ta="ஓனர் போட்ட பணம்" /></span><b className="c-purple">{inr(t.ownIn)}</b>{t.ownOut > 0 && <span className="note"><B en={`taken out ${inr(t.ownOut)}`} ta="எடுத்தது" /></span>}</div>
          <div><span className="note"><B en="Money in business" ta="தொழிலில் இருப்பு" /></span><b className={t.inBiz < 0 ? 'bad' : 'c-blue'}>{inr(t.inBiz)}</b></div>
        </div>
        {short && <div className="till-short bad"><i className="dot bad" /><B en={`Short ${inr(-t.inBiz)} · add owner money`} ta="ஓனர் பணம் போடணும்" /></div>}
      </section>

      <section className="kpis k3">
        <div className="kpi"><span className="kt"><B en="Income" ta="வரவு" /></span><span className="val c-green">{inr(m.income)}</span>
          <span className="note"><B en={`Trip profit ${inr(m.trip)} (${m.trips} trips)${m.other ? ' · other ' + inr(m.other) : ''}`} ta="டிரிப் லாபம் · இதர" /></span></div>
        <div className="kpi"><span className="kt"><B en="Expense" ta="செலவு" /></span><span className="val c-red">{inr(m.expense)}</span>
          <span className="note">{byHead.slice(0, 3).map(([h, x]) => `${h} ${inr(x)}`).join(' · ') || '—'}</span></div>
        <div className="kpi"><span className="kt"><B en="This month net" ta="இந்த மாதம் நிகர லாபம்" /></span><span className={`val ${m.net < 0 ? 'bad' : 'c-blue'}`}>{inr(m.net)}</span>
          <span className="note"><B en={`Income − expense${m.ownIn || m.ownOut ? ` · owner in ${inr(m.ownIn)} / out ${inr(m.ownOut)}` : ''}`} ta="வரவு − செலவு" /></span></div>
      </section>

      {can.edit && (
        <section className="panel" id="acc-form">
          <h2>{editing ? <B en="Edit entry" ta="பதிவை மாற்று" /> : <B en="Add entry" ta="பதிவு சேர்" />}</h2>
          <div className="acc-f">
            <div className="seg kinds" role="group" aria-label="Kind of entry">
              {KINDS.map(([k, en, ta]) => <button type="button" key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}><B en={en} ta={ta} /></button>)}
            </div>
            <div className="acc-row">
              <label className="f"><span><B en="Amount ₹" ta="அமௌண்ட்" /></span><input className="n" inputMode="decimal" value={String(v.amount ?? '')} onChange={(e) => setV({ ...v, amount: e.target.value })} aria-label="Amount" /></label>
              <div className="f"><label htmlFor="acc-d"><B en="Date" ta="தேதி" /></label><DateInput id="acc-d" value={v.date} onChange={(d) => setV({ ...v, date: d })} label="Date" /></div>
              {kind === 'out' && (
                <label className="f"><span><B en="Head" ta="எதற்கு" /></span>
                  <select value={v.head} onChange={(e) => setV({ ...v, head: e.target.value })}>
                    {expHeads.map((h) => <option key={h.k} value={h.k}>{T(h.en, h.ta)}</option>)}
                    {!expHeads.some((h) => h.k === v.head) && <option value={v.head}>{v.head}</option>}
                  </select></label>
              )}
              {kind === 'in' && (
                <label className="f"><span><B en="Head" ta="எதற்கு" /></span>
                  <select value={v.head} onChange={(e) => setV({ ...v, head: e.target.value })}>
                    {INCOME_HEADS.map((h) => <option key={h.k} value={h.k}>{T(h.en, h.ta)}</option>)}
                  </select></label>
              )}
              {kind === 'adj' && (
                <label className="f"><span><B en="Adds to" ta="எதில் சேர்க்க" /></span>
                  <select value={v.dir} onChange={(e) => setV({ ...v, dir: e.target.value as EntryDir })}>
                    <option value="in">{T('+ add to income', 'வரவில் சேர்')}</option>
                    <option value="out">{T('− add to expense', 'செலவில் சேர்')}</option>
                  </select></label>
              )}
              <label className="f"><span><B en="Truck" ta="வண்டி" /></span>
                <select value={v.vehicle} onChange={(e) => setV({ ...v, vehicle: e.target.value })}>
                  <option value="">{T('Whole business', 'பொது')}</option>{regs.map((r) => <option key={r}>{r}</option>)}
                </select></label>
              <label className="f grow"><span><B en={kind === 'adj' ? 'Details (reason needed)' : 'Details'} ta="விவரம்" /></span>
                <input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder={kind === 'in' ? T('e.g. scrap sale', 'உதா. பழைய சாமான்') : kind === 'adj' ? T('Why this adjustment', 'எதற்கு') : ''} aria-invalid={reasonMissing && !!num(v.amount)} /></label>
              <label className="f"><span><B en={kind === 'in' || kind === 'own-in' ? 'Received in' : 'Paid from'} ta="கேஷ் / பேங்க்" /></span>
                <select value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })}>
                  {froms.map((x) => <option key={x}>{x}</option>)}{!froms.includes(v.from) && <option>{v.from}</option>}
                </select></label>
            </div>
            <div className="acc-row end">
              {kind === 'out' && <label className="note"><input type="checkbox" checked={!!v.repeat} onChange={(e) => setV({ ...v, repeat: e.target.checked })} /> <B en="Repeats every month (EMI)" ta="ஒவ்வொரு மாதமும் (EMI)" /></label>}
              {kind === 'out' && v.repeat && <label className="note"><B en="Last month (blank = keeps going)" ta="கடைசி மாதம்" /> <input type="month" value={v.until || ''} onChange={(e) => setV({ ...v, until: e.target.value })} /></label>}
              <span className="note"><B en="Bill photo" ta="பில் போட்டோ" /></span><Photos ids={v.photos} onChange={(p) => setV({ ...v, photos: p })} />
              {(kind === 'own-in' || kind === 'own-out') && <span className="note"><B en="Owner money is not income or expense; it changes only Money in business." ta="ஓனர் பணம் லாபத்தில் சேராது." /></span>}
              {reasonMissing && !!num(v.amount) && <span className="note bad"><B en="Write the reason in Details" ta="காரணம் எழுதவும்" /></span>}
              <span className="acc-acts">
                {editing && <button type="button" className="ghost" onClick={cancel}><B en="Cancel" ta="கேன்சல்" /></button>}
                <button type="button" className="btn" disabled={!canSave} onClick={save}>{editing ? <B en="Save changes" ta="மாற்றம் சேவ்" /> : <B en="Save" ta="சேவ்" />}</button>
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="ov-grid">
        <div className="panel">
          <h2><B en="Day book" ta="தினசரி கணக்கு" />
            <span className="chips" style={{ marginLeft: 'auto' }}>
              {([['all', 'All', 'எல்லாம்'], ['trip', 'Trip profit', 'டிரிப் லாபம்'], ['exp', 'Expenses', 'செலவு'], ['own', 'Owner / adjust', 'ஓனர் / அட்ஜஸ்ட்']] as const).map(([k, en, ta]) => (
                <button key={k} type="button" className={f === k ? 'on' : ''} aria-pressed={f === k} onClick={() => setF(k)}>{en} <span className="ta">{ta}</span></button>
              ))}
            </span>
          </h2>
          {!lines.length ? <div className="empty"><B en={`Nothing in ${monName(ym).split(' / ')[0]}.`} ta="இந்த மாதம் எதுவும் இல்லை." /></div> : (
            <div className="tblwrap">
              <table className="day-t">
                <thead><tr><th>Date<span className="ta">தேதி</span></th><th>Details<span className="ta">விவரம்</span></th><th>Head<span className="ta">எதற்கு</span></th><th>Truck<span className="ta">வண்டி</span></th><th className="num">In<span className="ta">வரவு</span></th><th className="num">Out<span className="ta">செலவு</span></th>{can.edit && <th />}</tr></thead>
                <tbody>{lines.map((l: DayLine) => (
                  <tr key={l.key}>
                    <td>{fmtD(l.date)}</td>
                    <td><b>{l.details}</b>
                      {l.sheetId ? <div><button type="button" className="link" onClick={() => router.push(`/dashboard/sheets/${l.sheetId}`)}><B en="Open trip sheet · auto" ta="ஷீட் ஓப்பன் · தானாக" /></button></div>
                        : l.sub && <span className="note"> · {l.sub}</span>}{l.entry?.photos?.length ? ' 📷' : ''}</td>
                    <td>{l.head}</td>
                    <td>{l.vehicle ? <Plate reg={l.vehicle} /> : '—'}</td>
                    <td className="num">{l.amtIn ? <span className="c-green">{inr(l.amtIn)}</span> : l.ownIn ? <span className="c-purple">{inr(l.ownIn)}</span> : ''}</td>
                    <td className="num">{l.amtOut ? <span className="c-red">{inr(l.amtOut)}</span> : l.ownOut ? <span className="c-purple">{inr(l.ownOut)}</span> : ''}</td>
                    {can.edit && <td className="row-a">{l.entry && !l.repeat && <>
                      <button type="button" className="link" aria-label="Edit entry" onClick={() => edit(l.entry!)}>✎</button>
                      <ConfirmButton className="link danger" onConfirm={() => remove(l.entry!)}>×</ConfirmButton>
                    </>}</td>}
                  </tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={4}><B en="Total (owner money not counted)" ta="மொத்தம்" /></td><td className="num c-green">{inr(lines.reduce((a, l) => a + l.amtIn, 0))}</td><td className="num c-red">{inr(lines.reduce((a, l) => a + l.amtOut, 0))}</td>{can.edit && <td />}</tr></tfoot>
              </table>
            </div>
          )}
        </div>
        <div className="panel">
          <h2><B en="Where money went" ta="எதில் செலவு" /></h2>
          <div className="bars">
            {byHead.length ? byHead.map(([h, x]) => (
              <div className="barrow" key={h}><span>{h}</span><div className="track"><span style={{ width: `${(x / mx) * 100}%` }} /></div><span className="num">{inr(x)}</span></div>
            )) : <div className="note"><B en="No business expenses this month." ta="செலவு இல்லை." /></div>}
          </div>
          <div className="note" style={{ padding: '0 18px 14px' }}><B en="Each closed trip sheet adds one line: its profit. Rent, diesel, toll, bata and advances stay inside the trip sheet." ta="க்ளோஸ் ஆன ஒவ்வொரு ஷீட்டின் லாபமும் ஒரு வரியாக வரும்." /></div>
        </div>
      </section>
    </>
  )
}
