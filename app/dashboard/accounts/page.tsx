'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ADJUST, monthLines, ownerMonths, shiftYm, tillDate, totalsOf, type DayLine } from '@/lib/convoy/accounts'
import { fmtD, inr, MON, MON_TA, num, T, today, uid } from '@/lib/convoy/format'
import { INCOME_HEADS, settingsOf } from '@/lib/convoy/settings'
import type { Entry, EntryDir } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { B, ConfirmButton, Head, Photos, Plate } from '@/components/convoy/ui'

const monName = (ym: string) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)} / ${MON_TA[+ym.slice(5, 7) - 1]}`

/** Business tab: expense, other income, adjustment ±. Owner tab: owner money in / took out (never profit or loss). */
type Kind = 'out' | 'in' | 'own-in' | 'own-out' | 'adj'
const BIZ_KINDS: [Kind, string, string][] = [['out', '− Expense', 'செலவு'], ['in', '+ Other income', 'இதர வரவு'], ['adj', 'Adjustment ±', 'அட்ஜஸ்ட்மென்ட்']]
const OWN_KINDS: [Kind, string, string][] = [['own-in', 'Owner money in', 'ஓனர் பணம் போட்டது'], ['own-out', 'Owner took out', 'ஓனர் எடுத்தது']]
const kindOf = (e: Entry): Kind => (e.head === ADJUST ? 'adj' : e.dir)
const isOwn = (k: Kind) => k === 'own-in' || k === 'own-out'
type Tab = 'biz' | 'own'
type Filter = 'all' | 'trip' | 'exp' | 'adj'

/** Accounts: Business account (profit & loss) and Owner money in / out (not profit, not loss), each with a truck picker. */
export default function AccountsPage() {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const st = settingsOf(book)
  const [tab, setTab] = useState<Tab>('biz')
  const [ym, setYm] = useState(today().slice(0, 7))
  const [truck, setTruck] = useState('')
  const [f, setF] = useState<Filter>('all')
  const heads = [...st.bizHeads, ...INCOME_HEADS]
  const headName = (k: string) => heads.find((h) => h.k === k)?.en || k
  const regs = [...new Set([...book.vehicles.map((v) => v.reg), ...book.sheets.map((s) => s.vehicle)].filter(Boolean))].sort()

  const all = monthLines(book, ym, headName, truck)
  const m = totalsOf(all)
  const nowYm = today().slice(0, 7)
  const lastYm = nowYm > ym ? nowYm : ym
  const { first, t } = tillDate(book, lastYm, headName, truck)
  const own = t.ownIn - t.ownOut
  const biz = all.filter((l) => l.kind !== 'own-in' && l.kind !== 'own-out')
  const lines = biz.filter((l) => f === 'all' || (f === 'trip' ? l.kind === 'trip' : f === 'exp' ? l.kind === 'out' : l.kind === 'adj'))
  const byHead = Object.entries(biz.filter((l) => l.amtOut && l.kind !== 'trip').reduce((mm, l) => { mm[l.head] = (mm[l.head] || 0) + l.amtOut; return mm }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])
  const mx = Math.max(1, ...byHead.map((x) => x[1]))

  // owner tab: every owner entry till date (newest first) and month by month
  const ownEntries = book.entries.filter((e) => (e.dir === 'own-in' || e.dir === 'own-out') && (!truck || e.vehicle === truck)).sort((a, b) => b.date.localeCompare(a.date))
  const nIn = ownEntries.filter((e) => e.dir === 'own-in').length
  const nOut = ownEntries.length - nIn
  const months = ownerMonths(book, nowYm, headName, truck)

  // ---------- add / edit form (one per tab) ----------
  const blank = (k: Kind): Entry => ({
    id: uid(), date: isOwn(k) || nowYm === ym ? today() : ym + '-01', dir: k === 'adj' ? 'in' : k,
    head: k === 'adj' ? ADJUST : k === 'out' ? st.bizHeads[0]?.k || 'other' : k === 'in' ? INCOME_HEADS[0].k : k,
    amount: '', from: 'Cash', vehicle: truck, note: '', repeat: false, until: '', photos: [],
  })
  const [v, setV] = useState<Entry>(() => blank('out'))
  const [editing, setEditing] = useState(false)
  const kind = kindOf(v)
  const switchTab = (x: Tab) => { setTab(x); setEditing(false); setV(blank(x === 'own' ? 'own-in' : 'out')) }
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
  // editing an owner entry from anywhere opens the Owner tab
  const edit = (e: Entry) => {
    setTab(isOwn(kindOf(e)) ? 'own' : 'biz')
    setV({ ...e, photos: e.photos || [] })
    setEditing(true)
    requestAnimationFrame(() => document.getElementById('acc-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }
  const cancel = () => { setEditing(false); setV(blank(kind)) }
  const remove = (e: Entry) => { mutate((b) => { b.entries = b.entries.filter((x) => x.id !== e.id) }); if (v.id === e.id) cancel(); toast('Deleted / டெலீட் ஆனது') }
  const froms = ['Cash', ...st.banks]
  const truckName = truck || T('all trucks', 'எல்லா வண்டியும்')
  const short = t.inBiz < 0

  const picker = (
    <div className="truck-pick" role="group" aria-label="Truck">
      <span className="note"><B en="Truck" ta="வண்டி" /></span>
      <button type="button" className={!truck ? 'on' : ''} aria-pressed={!truck} onClick={() => setTruck('')}><B en="Overall" ta="எல்லா வண்டியும்" /></button>
      {regs.map((r) => <button type="button" key={r} className={`mono${truck === r ? ' on' : ''}`} aria-pressed={truck === r} onClick={() => setTruck(r)}>{r}</button>)}
    </div>
  )

  const form = can.edit && (
    <section className="panel" id="acc-form">
      <h2>{editing ? <B en="Edit entry" ta="பதிவை மாற்று" /> : <B en="Add entry" ta="பதிவு சேர்" />}</h2>
      <div className="acc-f">
        <div className="seg kinds" role="group" aria-label="Kind of entry">
          {(tab === 'own' ? OWN_KINDS : BIZ_KINDS).map(([k, en, ta]) => <button type="button" key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}><B en={en} ta={ta} /></button>)}
        </div>
        <div className="acc-row">
          <label className="f"><span><B en="Amount ₹" ta="அமௌண்ட்" /></span><input className="n" inputMode="decimal" value={String(v.amount ?? '')} onChange={(e) => setV({ ...v, amount: e.target.value })} aria-label="Amount" /></label>
          <div className="f"><label htmlFor="acc-d"><B en="Date" ta="தேதி" /></label><DateInput id="acc-d" value={v.date} onChange={(d) => setV({ ...v, date: d })} label="Date" /></div>
          {(kind === 'out' || kind === 'in') && (
            <label className="f"><span><B en="Head" ta="எதற்கு" /></span>
              <select value={v.head} onChange={(e) => setV({ ...v, head: e.target.value })}>
                {(kind === 'out' ? st.bizHeads : INCOME_HEADS).map((h) => <option key={h.k} value={h.k}>{T(h.en, h.ta)}</option>)}
                {!(kind === 'out' ? st.bizHeads : INCOME_HEADS).some((h) => h.k === v.head) && <option value={v.head}>{v.head}</option>}
              </select></label>
          )}
          {kind === 'adj' && (
            <label className="f"><span><B en="Adds to" ta="எதில் சேர்க்க" /></span>
              <select value={v.dir} onChange={(e) => setV({ ...v, dir: e.target.value as EntryDir })}>
                <option value="in">{T('+ add to income', 'வரவில் சேர்')}</option>
                <option value="out">{T('− add to expense', 'செலவில் சேர்')}</option>
              </select></label>
          )}
          <label className="f"><span><B en="Truck (optional)" ta="வண்டி" /></span>
            <select value={v.vehicle} onChange={(e) => setV({ ...v, vehicle: e.target.value })}>
              <option value="">{T('All trucks', 'எல்லா வண்டி')}</option>{regs.map((r) => <option key={r}>{r}</option>)}
            </select></label>
          <label className="f grow"><span><B en={kind === 'adj' ? 'Details (reason needed)' : 'Details'} ta="விவரம்" /></span>
            <input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder={kind === 'in' ? T('e.g. scrap sale', 'உதா. பழைய சாமான்') : kind === 'adj' ? T('Why this adjustment', 'எதற்கு') : kind === 'own-in' ? T('e.g. from savings for tyres', 'உதா. டயருக்கு') : ''} aria-invalid={reasonMissing && !!num(v.amount)} /></label>
          <label className="f"><span><B en={kind === 'in' || kind === 'own-in' ? 'Received in (cash / bank)' : 'Paid from (cash / bank)'} ta="கேஷ் / பேங்க்" /></span>
            <select value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })}>
              {froms.map((x) => <option key={x}>{x}</option>)}{!froms.includes(v.from) && <option>{v.from}</option>}
            </select></label>
        </div>
        <div className="acc-row end">
          {kind === 'out' && <label className="note"><input type="checkbox" checked={!!v.repeat} onChange={(e) => setV({ ...v, repeat: e.target.checked })} /> <B en="Repeats every month (EMI)" ta="ஒவ்வொரு மாதமும் (EMI)" /></label>}
          {kind === 'out' && v.repeat && <label className="note"><B en="Last month (blank = keeps going)" ta="கடைசி மாதம்" /> <input type="month" value={v.until || ''} onChange={(e) => setV({ ...v, until: e.target.value })} /></label>}
          {!isOwn(kind) && <><span className="note"><B en="Bill photo" ta="பில் போட்டோ" /></span><Photos ids={v.photos} onChange={(p) => setV({ ...v, photos: p })} /></>}
          {reasonMissing && !!num(v.amount) && <span className="note bad"><B en="Write the reason in Details" ta="காரணம் எழுதவும்" /></span>}
          <span className="acc-acts">
            {editing && <button type="button" className="ghost" onClick={cancel}><B en="Cancel" ta="கேன்சல்" /></button>}
            <button type="button" className="btn" disabled={!canSave} onClick={save}>{editing ? <B en="Save changes" ta="மாற்றம் சேவ்" /> : <B en="Save" ta="சேவ்" />}</button>
          </span>
        </div>
      </div>
    </section>
  )

  const rowActs = (e: Entry) => can.edit && (
    <td className="row-a">
      <button type="button" className="link" aria-label="Edit entry" onClick={() => edit(e)}>✎</button>
      <ConfirmButton className="link danger" onConfirm={() => remove(e)}>×</ConfirmButton>
    </td>
  )

  return (
    <>
      <Head title={<B en="Accounts" ta="வரவு செலவு கணக்கு" />}
        sub={tab === 'biz'
          ? <B en="Trip profit comes in by itself when a sheet is closed · business costs go out" ta="ஷீட் க்ளோஸ் செய்தால் லாபம் தானாக வரும் · வியாபார செலவு இங்கே" />
          : <B en="Owner money is tracked here, kept apart from profit" ta="ஓனர் பணம் இங்கே தனியாக, லாபத்தில் சேராது" />}>
        {tab === 'biz' && (
          <span className="mon-nav">
            <button type="button" className="ghost" aria-label="Previous month" onClick={() => setYm(shiftYm(ym, -1))}>‹</button>
            <b>{monName(ym)}</b>
            <button type="button" className="ghost" aria-label="Next month" onClick={() => setYm(shiftYm(ym, 1))}>›</button>
          </span>
        )}
      </Head>

      <div className="acc-tabs" role="tablist" aria-label="Accounts">
        <button type="button" role="tab" aria-selected={tab === 'biz'} className={tab === 'biz' ? 'on' : ''} onClick={() => switchTab('biz')}>
          <b>Business account</b><span className="ta">தொழில் கணக்கு</span><small>Profit &amp; loss</small>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'own'} className={tab === 'own' ? 'on' : ''} onClick={() => switchTab('own')}>
          <b>Owner money in / out</b><span className="ta">ஓனர் பணம் போட்டது / எடுத்தது</span><small>Not profit, not loss</small>
        </button>
      </div>

      {picker}

      {tab === 'biz' ? <>
        <section className="panel till">
          <div className="till-h">
            <b><B en="Till date" ta="இதுவரை மொத்தம்" /></b>
            <span className="note">Since {monName(first)} · {truckName}</span>
          </div>
          <div className="till-n">
            <div><span className="note"><B en="Income" ta="வரவு" /></span><b className="c-green">{inr(t.income)}</b></div>
            <div><span className="note"><B en="Expense" ta="செலவு" /></span><b className="c-red">{inr(t.expense)}</b></div>
            <div><span className="note"><B en="Net · profit / loss" ta="லாபம் / நஷ்டம்" /></span><b className={t.net < 0 ? 'bad' : 'c-blue'}>{inr(t.net)}</b></div>
            <div><span className="note"><B en="Owner money · not profit" ta="ஓனர் பணம்" /></span><b className="c-purple">{inr(own)}</b>
              <button type="button" className="link" onClick={() => switchTab('own')}><B en="Owner in / out →" ta="ஓனர் பணம்" /></button></div>
            <div><span className="note"><B en="Money in business" ta="தொழிலில் இருப்பு" /></span><b className={t.inBiz < 0 ? 'bad' : 'c-blue'}>{inr(t.inBiz)}</b><span className="note"><B en="profit + owner money" ta="லாபம் + ஓனர் பணம்" /></span></div>
          </div>
          {short && <div className="till-short bad"><i className="dot bad" /><B en={`Short ${inr(-t.inBiz)} · add owner money`} ta="ஓனர் பணம் போடணும்" /></div>}
        </section>

        <section className="kpis k3">
          <div className="kpi"><span className="kt"><B en="Income" ta="வரவு" /></span><span className="val c-green">{inr(m.income)}</span>
            <span className="note"><B en={`Trip profit ${inr(m.trip)} (${m.trips} trips)${m.other ? ' · other ' + inr(m.other) : ''}`} ta="டிரிப் லாபம் · இதர" /></span></div>
          <div className="kpi"><span className="kt"><B en="Expense" ta="செலவு" /></span><span className="val c-red">{inr(m.expense)}</span>
            <span className="note">{byHead.slice(0, 3).map(([h, x]) => `${h} ${inr(x)}`).join(' · ') || '—'}</span></div>
          <div className="kpi"><span className="kt"><B en="This month net" ta="இந்த மாதம் லாபம் / நஷ்டம்" /></span><span className={`val ${m.net < 0 ? 'bad' : 'c-blue'}`}>{inr(m.net)}</span>
            <span className="note"><B en="Income − expense (profit / loss)" ta="வரவு − செலவு" /></span></div>
        </section>

        {form}

        <section className="ov-grid">
          <div className="panel">
            <h2><B en="Day book" ta="தினசரி கணக்கு" />
              <span className="chips" style={{ marginLeft: 'auto' }}>
                {([['all', 'All', 'எல்லாம்'], ['trip', 'Trip profit', 'டிரிப் லாபம்'], ['exp', 'Expenses', 'செலவு'], ['adj', 'Adjustments', 'அட்ஜஸ்ட்மென்ட்']] as const).map(([k, en, ta]) => (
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
                      <td className="num">{l.amtIn ? <span className="c-green">{inr(l.amtIn)}</span> : ''}</td>
                      <td className="num">{l.amtOut ? <span className="c-red">{inr(l.amtOut)}</span> : ''}</td>
                      {can.edit && (l.entry && !l.repeat ? rowActs(l.entry) : <td />)}
                    </tr>
                  ))}</tbody>
                  <tfoot><tr><td colSpan={4}><B en="Total" ta="மொத்தம்" /></td><td className="num c-green">{inr(lines.reduce((a, l) => a + l.amtIn, 0))}</td><td className="num c-red">{inr(lines.reduce((a, l) => a + l.amtOut, 0))}</td>{can.edit && <td />}</tr></tfoot>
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
      </> : <>
        <p className="note own-intro"><B en="Money the owner puts into the business or takes out. It is kept here only to track it — it is never counted as profit or loss." ta="ஓனர் போட்ட / எடுத்த பணம் இங்கே கணக்குக்கு மட்டும். இது லாபத்திலும் வராது, நஷ்டத்திலும் வராது." /></p>
        <section className="kpis">
          <div className="kpi"><span className="kt"><B en="Put in till date" ta="இதுவரை போட்டது" /></span><span className="val c-purple">{inr(t.ownIn)}</span><span className="note"><B en={`${nIn} times`} ta="முறை" /></span></div>
          <div className="kpi"><span className="kt"><B en="Taken out till date" ta="இதுவரை எடுத்தது" /></span><span className="val">{inr(t.ownOut)}</span><span className="note"><B en={`${nOut} times`} ta="முறை" /></span></div>
          <div className="kpi"><span className="kt"><B en="Owner money in business" ta="தொழிலில் ஓனர் பணம்" /></span><span className="val c-purple">{inr(own)}</span><span className="note"><B en="put in − taken out" ta="போட்டது − எடுத்தது" /></span></div>
          <div className="kpi"><span className="kt"><B en="Business profit / loss" ta="தொழில் லாபம் / நஷ்டம்" /></span><span className={`val ${t.net < 0 ? 'bad' : 'ok'}`}>{inr(t.net)}</span>
            <span className={`note${short ? ' bad' : ''}`}>{short ? <B en={`Short ${inr(-t.inBiz)}`} ta="பணம் குறைவு" /> : <B en={`Money in business ${inr(t.inBiz)}`} ta="தொழிலில் இருப்பு" />}</span></div>
        </section>

        {form}

        <section className="panel">
          <h2><B en="Owner entries" ta="ஓனர் பதிவுகள்" /></h2>
          {!ownEntries.length ? <div className="empty"><B en="No owner money entered yet." ta="இன்னும் ஓனர் பணம் இல்லை." /></div> : (
            <div className="tblwrap">
              <table className="day-t">
                <thead><tr><th>Date<span className="ta">தேதி</span></th><th>Details<span className="ta">விவரம்</span></th><th>Truck<span className="ta">வண்டி</span></th><th>Cash / bank<span className="ta">கேஷ் / பேங்க்</span></th><th className="num">Put in<span className="ta">போட்டது</span></th><th className="num">Took out<span className="ta">எடுத்தது</span></th>{can.edit && <th />}</tr></thead>
                <tbody>{ownEntries.map((e) => (
                  <tr key={e.id}>
                    <td>{fmtD(e.date)}</td>
                    <td><b>{e.note || '—'}</b><div className="note">{e.dir === 'own-in' ? <B en="Owner money in" ta="ஓனர் பணம் போட்டது" /> : <B en="Owner took out" ta="ஓனர் எடுத்தது" />}</div></td>
                    <td>{e.vehicle ? <Plate reg={e.vehicle} /> : <span className="note"><B en="All trucks" ta="எல்லா வண்டி" /></span>}</td>
                    <td>{e.from}</td>
                    <td className="num">{e.dir === 'own-in' ? <b className="c-purple">{inr(num(e.amount))}</b> : ''}</td>
                    <td className="num">{e.dir === 'own-out' ? <b>{inr(num(e.amount))}</b> : ''}</td>
                    {rowActs(e)}
                  </tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={4}><B en="Total" ta="மொத்தம்" /></td><td className="num c-purple">{inr(t.ownIn)}</td><td className="num">{inr(t.ownOut)}</td>{can.edit && <td />}</tr></tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h2><B en="Month by month" ta="மாதம் வாரியாக" /></h2>
          {!months.length ? <div className="empty"><B en="Nothing yet." ta="இன்னும் எதுவும் இல்லை." /></div> : (
            <div className="tblwrap">
              <table>
                <thead><tr><th>Month<span className="ta">மாதம்</span></th><th className="num">Profit / loss<span className="ta">லாபம் / நஷ்டம்</span></th><th className="num">Put in<span className="ta">போட்டது</span></th><th className="num">Took out<span className="ta">எடுத்தது</span></th><th className="num">Owner total<span className="ta">ஓனர் மொத்தம்</span></th></tr></thead>
                <tbody>{months.map((x) => (
                  <tr key={x.ym}>
                    <td>{monName(x.ym)}</td>
                    <td className="num"><span className={x.net < 0 ? 'c-red' : 'c-green'}>{inr(x.net)}</span></td>
                    <td className="num">{x.ownIn ? <span className="c-purple">{inr(x.ownIn)}</span> : '—'}</td>
                    <td className="num">{x.ownOut ? inr(x.ownOut) : '—'}</td>
                    <td className="num"><b>{inr(x.total)}</b></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <div className="note" style={{ padding: '8px 16px 12px' }}><B en="See which months the trucks made a loss and how much owner money went in." ta="எந்த மாதம் நஷ்டம், எவ்வளவு ஓனர் பணம் போட்டோம் என்று பார்க்க." /></div>
        </section>
      </>}
    </>
  )
}
