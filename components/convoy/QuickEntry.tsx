'use client'

import { useEffect, useRef, useState } from 'react'
import { suggestions } from '@/lib/convoy/calc'
import { CATS, ADV_MODES, PMODES } from '@/lib/convoy/constants'
import { fmtD, inr, num, T, today } from '@/lib/convoy/format'
import { lastDieselRate, readQuick, type QFill, type QType } from '@/lib/convoy/smart'
import type { CatKey, PaidBy, PayMode, Sheet } from '@/lib/convoy/types'
import { askPhoto, askText } from './askClaude'
import { useBook } from './BookProvider'
import { DateInput, SuggestInput } from './inputs'
import { B, CloseX, Drawer } from './ui'

const TYPES: [QType, string, string][] = [
  ['diesel', 'Diesel', 'டீசல்'], ['toll', 'Toll', 'பாலம்'], ['advance', 'Advance', 'அட்வான்ஸ்'], ['rent', 'Rent received', 'வாடகை வசூல்'],
  ['rto', 'RTO', 'ஆர்.டி.ஓ'], ['pc', 'PC (police)', 'பி.சி'], ['naka', 'Naka / checkpost', 'நாக்கா'], ['other', 'Other expense', 'இதர செலவு'],
  ['extra', 'Extra bata', 'பின்படி'], ['workshop', 'Workshop', 'பட்டறை'],
]
// the four advance modes a person picks; "Carried balance" is only written by settlement
const QADV = ADV_MODES.slice(0, 4)

interface Form {
  date: string; desc: string; litres: string; rate: string; amount: string; by: PaidBy
  advMode: string; note: string; load: number; payMode: PayMode
}

const due = (s: Sheet, i: number) => {
  const l = s.loads[i]
  return num(l.rent) - (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
}

/** Open sheet if any, else the newest sheet not yet settled, else the newest. Closed sheets are never offered. */
function defaultSheet(all: Sheet[], openId: string | null) {
  const sheets = all.filter((s) => !s.closed)
  if (openId && sheets.some((s) => s.id === openId)) return openId
  const byNew = [...sheets].sort((a, b) => (b.from || b.to || '').localeCompare(a.from || a.to || '') || (b.created || 0) - (a.created || 0))
  return (byNew.find((s) => !s.settled) || byNew[0])?.id || ''
}

/** Opens Quick add from anywhere on the page, e.g. the Finish box's "Enter rent received". */
export const openQuick = (type: QType = 'diesel') => window.dispatchEvent(new CustomEvent('pm-quick', { detail: type }))

export function QuickFab({ openId, onSheet }: { openId: string | null; onSheet?: boolean }) {
  const [open, setOpen] = useState<QType | null>(null)
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<QType>).detail || 'diesel')
    window.addEventListener('pm-quick', on)
    return () => window.removeEventListener('pm-quick', on)
  }, [])
  return (
    <>
      <button type="button" className={onSheet ? 'fab on-sheet' : 'fab'} onClick={() => setOpen('diesel')} aria-label="Quick add / உடனே சேர்">
        <span aria-hidden="true">+</span><span className="fab-t"><B en="Quick add" ta="உடனே சேர்" /></span>
      </button>
      {open && <QuickPane openId={openId} start={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function QuickPane({ openId, start, onClose }: { openId: string | null; start: QType; onClose: () => void }) {
  const { book, mutate, toast, session } = useBook()
  const [sheetId, setSheetId] = useState(() => defaultSheet(book.sheets, openId))
  const [type, setType] = useState<QType>(start)
  const s = book.sheets.find((x) => x.id === sheetId)
  const [f, setF] = useState<Form>(() => blank(start, s))
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<React.ReactNode>('')
  const [err, setErr] = useState<React.ReactNode>('')
  const [glow, setGlow] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<'' | 'fill' | 'scan'>('')
  const [found, setFound] = useState<{ on: boolean; q: QFill }[]>([])
  const box = useRef<HTMLDivElement>(null)
  const pic = useRef<HTMLInputElement>(null)

  function blank(t: QType, sh: Sheet | undefined): Form {
    const fm: Form = { date: today(), desc: '', litres: '', rate: '', amount: '', by: 'driver', advMode: 'GPay', note: '', load: 0, payMode: 'account' }
    if (t === 'diesel') {
      fm.by = 'office'
      fm.rate = String(lastDieselRate(sh?.vehicle || '', book.sheets))
    } else if (t === 'rent' && sh) {
      const i = sh.loads.findIndex((_, k) => num(sh.loads[k].rent) && due(sh, k) > 0)
      fm.load = i >= 0 ? i : Math.max(0, sh.loads.findIndex((l) => num(l.rent)))
      if (i >= 0) fm.amount = String(due(sh, i))
    } else if (t !== 'advance') {
      fm.by = CATS.find((c) => c.k === t)!.by
    }
    return fm
  }

  const reset = (t: QType, sh = s) => { setType(t); setF(blank(t, sh)); setErr('') }
  const set = (k: keyof Form, v: string | number) => setF((o) => {
    const n = { ...o, [k]: v } as Form
    if ((k === 'litres' || k === 'rate') && num(n.litres) && num(n.rate)) n.amount = String(Math.round(num(n.litres) * num(n.rate)))
    if (k === 'load' && s) { const d = due(s, +v); n.amount = d > 0 ? String(d) : '' }
    return n
  })

  // glow fades on its own
  useEffect(() => {
    if (!glow.size) return
    const t = setTimeout(() => setGlow(new Set()), 1600)
    return () => clearTimeout(t)
  }, [glow])

  /** Form values for one read entry, on top of `start`; also returns which boxes were filled. */
  const merge = (q: QFill, t: QType, start: Form): [Form, string[]] => {
    const out = { ...start }
    const lit: string[] = []
    const put = (k: keyof Form, v: string | number | undefined) => { if (v !== undefined && v !== '') { (out as unknown as Record<string, unknown>)[k] = String(v); lit.push(k) } }
    put('date', q.date)
    if (t === 'diesel') {
      put('litres', q.litres)
      put('rate', q.rate)
    }
    put('amount', q.amount ?? (q.litres && (q.rate || num(out.rate)) ? Math.round(q.litres * (q.rate || num(out.rate))) : undefined))
    if (t === 'advance') { put('advMode', q.advMode); put('note', q.place) }
    else if (t === 'rent') { put('payMode', q.payMode); put('note', q.place) }
    else { put('by', q.by); put('desc', q.place) }
    return [out, lit]
  }
  const show = (q: QFill) => {
    const t = q.type || type
    const [form, lit] = merge(q, t, t !== type ? blank(t, s) : f)
    setType(t)
    setF(form)
    setErr('')
    setGlow(new Set(lit.concat(t !== type ? ['type'] : [])))
    setMsg(lit.length ? <span className="ok">✓ <B en="Filled in · check and save" ta="போட்டாச்சு · செக் பண்ணி சேவ் செய்யவும்" /></span>
      : <span className="warn"><B en="Could not read that. Type the amount below." ta="புரியவில்லை. கீழே அமௌண்ட் போடவும்." /></span>)
  }
  /** One entry fills the form; several become a tick list. */
  const take = (list: QFill[]) => {
    if (list.length === 1) { setFound([]); show(list[0]); return }
    setFound(list.map((q) => ({ on: !!q.amount, q })))
    setMsg(<span className="ok">✓ <B en={`${list.length} entries found · tick and add`} ta="பதிவுகள் கிடைத்தன · செக் பண்ணி சேர்க்கவும்" /></span>)
  }

  const fill = async () => {
    if (!text.trim() || busy) return
    if (session.ai) {
      setBusy('fill')
      setMsg(<B en="Reading…" ta="படிக்கிறது…" />)
      try {
        const list = await askText(text)
        if (list.length) { take(list); return }
      } catch { /* the built-in reader below takes over */ } finally { setBusy('') }
    }
    setFound([])
    show(readQuick(text))
  }

  const scan = async (file?: File) => {
    if (!file) return
    setBusy('scan')
    setFound([])
    setMsg(<B en="Reading the bill…" ta="பில்லை படிக்கிறது…" />)
    try {
      const list = await askPhoto(file)
      if (list.length) take(list)
      else setMsg(<span className="warn"><B en="No amount found on this photo. Try a clearer photo or type it." ta="அமௌண்ட் தெரியவில்லை. தெளிவான படம் எடுக்கவும் அல்லது டைப் செய்யவும்." /></span>)
    } catch {
      setMsg(<span className="warn"><B en="Could not read the photo. Type the entry instead." ta="படத்தை படிக்க முடியவில்லை. டைப் செய்யவும்." /></span>)
    } finally { setBusy('') }
  }

  /** Puts one entry in its section of the sheet, exactly as if typed there. */
  const post = (sh: Sheet, t: QType, v: Form) => {
    const amt = num(v.amount)
    if (t === 'advance') sh.advances.push({ date: v.date, mode: v.advMode, amount: amt, note: v.note })
    else if (t === 'rent') {
      const l = sh.loads[v.load]
      l.payments = l.payments || []
      l.payments.push({ date: v.date, mode: v.payMode, amount: amt, note: v.note })
    } else {
      const k = t as CatKey
      sh.lines[k] = sh.lines[k] || []
      sh.lines[k].push({ date: v.date, desc: v.desc, amount: amt, by: v.by, litres: t === 'diesel' ? v.litres : '', rate: t === 'diesel' ? v.rate : '' })
    }
  }

  const save = (again: boolean) => {
    if (!s) { setErr(<B en="Pick a trip sheet first." ta="முதலில் ஷீட் தேர்வு செய்யவும்." />); return }
    const amt = num(f.amount)
    if (!amt) { setErr(<B en="Enter the amount." ta="அமௌண்ட் போடவும்." />); return }
    if (type === 'rent' && !num(s.loads[f.load]?.rent)) { setErr(<B en="This sheet has no load with rent." ta="இந்த ஷீட்டில் வாடகை லோடு இல்லை." />); return }
    const label = TYPES.find((x) => x[0] === type)!
    mutate(() => post(s, type, f))
    toast(`${label[1]} ${inr(amt)} added to ${s.no || s.vehicle || 'sheet'} / ${label[2]} சேர்க்கப்பட்டது`)
    setText('')
    setMsg('')
    if (again) {
      reset(type)
      setTimeout(() => box.current?.querySelector<HTMLInputElement>('input.n:not([readonly]), .f input:not(.dt)')?.focus(), 0)
    } else onClose()
  }

  const canAdd = (q: QFill) => !!q.amount && (q.type !== 'rent' || !!s?.loads.some((l) => num(l.rent)))
  const ticked = found.filter((x) => x.on && canAdd(x.q))
  const addFound = () => {
    if (!s) { setErr(<B en="Pick a trip sheet first." ta="முதலில் ஷீட் தேர்வு செய்யவும்." />); return }
    // blank() is read inside the loop so each rent payment goes to the first load still due
    mutate(() => ticked.forEach(({ q }) => {
      const start = blank(q.type!, s)
      if (q.type === 'diesel') start.rate = ''
      post(s, q.type!, merge(q, q.type!, start)[0])
    }))
    const total = ticked.reduce((a, x) => a + (x.q.amount || 0), 0)
    toast(`${ticked.length} entries ${inr(total)} added to ${s.no || s.vehicle || 'sheet'} / ${ticked.length} பதிவுகள் சேர்க்கப்பட்டன`)
    onClose()
  }

  const enterTo = (next: string | 'save') => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (next === 'save') save(false)
    else box.current?.querySelector<HTMLInputElement>(`#${next}`)?.focus()
  }
  const g = (k: string) => (glow.has(k) ? 'glow' : undefined)
  const chips = <V,>(val: V, opts: [V, string, string][], on: (v: V) => void, k: string) => (
    <div className={`chips ${g(k) || ''}`} role="radiogroup">
      {opts.map((o) => (
        <button type="button" key={String(o[0])} role="radio" aria-checked={val === o[0]} className={val === o[0] ? 'on' : ''} onClick={() => on(o[0])}>
          <B en={o[1]} ta={o[2]} />
        </button>
      ))}
    </div>
  )
  const byChips = chips<PaidBy>(f.by, [['driver', 'Driver', 'டிரைவர்'], ['office', 'Office', 'ஆபிஸ்']], (v) => set('by', v), 'by')
  const textBox = (id: string, k: 'desc' | 'note', source: string, ph?: string, label = 'Details') => (
    <SuggestInput value={f[k]} onChange={(v) => set(k, v)} source={() => suggestions(book.sheets)[source] || []} placeholder={ph} label={label}
      inputProps={{ id, className: g(k), onKeyDown: enterTo('save') }} />
  )
  const isExp = type !== 'diesel' && type !== 'advance' && type !== 'rent'
  const cat = isExp ? CATS.find((c) => c.k === type)! : null
  const rentLoads = s ? s.loads.map((l, i) => ({ l, i })).filter(({ l }) => num(l.rent)) : []
  const sorted = book.sheets.filter((x) => !x.closed).sort((a, b) => (b.from || b.to || '').localeCompare(a.from || a.to || '') || (b.created || 0) - (a.created || 0))

  return (
    <Drawer onClose={onClose} up>
      <div className="pane quick" ref={box}>
        <div className="pane-h">
          <h3><B en="Quick add" ta="விரைவு பதிவு" /></h3>
          <CloseX onClick={onClose} />
        </div>

        <div className="smart">
          <div className="smart-row">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fill() } }}
              placeholder={session.ai ? T('Type or speak it, or scan the bill', 'டைப் / பேசு / பில் ஸ்கேன்') : T('Type or speak it', 'டைப் செய்யவும் அல்லது பேசவும்')}
              aria-label="Type or speak the entry"
              autoComplete="off"
            />
            <button type="button" className="ghost" disabled={!!busy} onClick={fill}><B en="Fill" ta="போடு" /></button>
          </div>
          {session.ai && (
            <>
              <button type="button" className="ghost scan-b" disabled={!!busy} onClick={() => pic.current?.click()}>📷 <B en="Scan bill" ta="பில் ஸ்கேன்" /></button>
              <input ref={pic} type="file" accept="image/*" hidden aria-label="Bill photo" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; scan(file) }} />
            </>
          )}
          <div className="note" role="status">{msg || <B en='e.g. "diesel 150 L 94.5 Avinashi cash". Use the mic on the phone keyboard to speak in Tamil or English.' ta="போன் கீபோர்டு மைக்கில் தமிழ் / ஆங்கிலத்தில் பேசலாம்" />}</div>
        </div>

        <div className="f">
          <label htmlFor="qe-sheet"><B en="Trip sheet" ta="டிரிப் ஷீட்" /></label>
          {sorted.length ? (
            <select id="qe-sheet" value={sheetId} onChange={(e) => { setSheetId(e.target.value); reset(type, book.sheets.find((x) => x.id === e.target.value)) }}>
              {sorted.map((x) => (
                <option key={x.id} value={x.id}>{(x.no || '—') + ' · ' + (x.vehicle || T('No vehicle', 'வண்டி இல்லை')) + ' · ' + fmtD(x.from) + (x.settled ? ' · ' + T('Driver settled', 'டிரைவர் செட்டில்') : '')}</option>
              ))}
            </select>
          ) : <div className="note"><B en="Make a trip sheet first." ta="முதலில் ஒரு ஷீட் உருவாக்கவும்." /></div>}
        </div>

        {found.length > 0 ? (
          <>
            <div className="scan-l">
              {found.map(({ on, q }, i) => {
                const lab = TYPES.find((x) => x[0] === q.type)!
                return (
                  <label key={i}>
                    <input type="checkbox" checked={on && canAdd(q)} disabled={!canAdd(q)} onChange={() => setFound(found.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} />
                    <b><B en={lab[1]} ta={lab[2]} /></b>
                    <b className="num">{q.amount ? inr(q.amount) : '—'}</b>
                    <span className="note">
                      {[fmtD(q.date || today()), q.place, q.litres && `${q.litres} L`, q.type === 'advance' ? q.advMode || 'GPay' : q.type === 'rent' ? T(...(PMODES.find((m) => m[0] === (q.payMode || 'account'))!.slice(1) as [string, string]))
                        : (q.by || CATS.find((c) => c.k === q.type)!.by) === 'driver' ? T('Driver', 'டிரைவர்') : T('Office', 'ஆபிஸ்')].filter(Boolean).join(' · ')}
                      {!q.amount && <span className="warn"> · <B en="no amount" ta="அமௌண்ட் இல்லை" /></span>}
                      {!!q.amount && !canAdd(q) && <span className="warn"> · <B en="no load with rent on this sheet" ta="வாடகை லோடு இல்லை" /></span>}
                    </span>
                  </label>
                )
              })}
            </div>
            <div className="err" role="alert">{err}</div>
            <div className="row">
              <button type="button" className="ghost" onClick={() => { setFound([]); setMsg('') }}><B en="Type it instead" ta="டைப் செய்" /></button>
              <button type="button" className="btn" disabled={!ticked.length} onClick={addFound}><B en={`Add to sheet (${ticked.length})`} ta="ஷீட்டில் சேர்" /></button>
            </div>
          </>
        ) : (
        <>
        <div className="f">
          <span className="flabel"><B en="What is it?" ta="என்ன பதிவு?" /></span>
          {chips<QType>(type, TYPES, (v) => reset(v), 'type')}
        </div>

        {type === 'diesel' && (
          <>
            <div className="qgrid">
              <div className="f"><label htmlFor="qe-l"><B en="Litres" ta="லிட்டர்" /></label><input id="qe-l" className={`n ${g('litres') || ''}`} inputMode="decimal" value={f.litres} onChange={(e) => set('litres', e.target.value)} onKeyDown={enterTo('qe-r')} /></div>
              <div className="f"><label htmlFor="qe-r"><B en="Rate" ta="விலை" /></label><input id="qe-r" className={`n ${g('rate') || ''}`} inputMode="decimal" value={f.rate} onChange={(e) => set('rate', e.target.value)} onKeyDown={enterTo('qe-a')} /></div>
              <div className="f"><label htmlFor="qe-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="qe-a" className={`n ${g('amount') || ''}`} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} onKeyDown={enterTo('save')} /></div>
            </div>
            <div className="f"><label htmlFor="qe-d"><B en="Bunk / place" ta="பங்க் / ஊர்" /></label>{textBox('qe-d', 'desc', 'dplace', undefined, 'Bunk / place')}</div>
            <div className="f"><span className="flabel"><B en="Paid by" ta="யார் கொடுத்தது" /></span>{byChips}</div>
          </>
        )}

        {type === 'advance' && (
          <>
            <div className="f"><label htmlFor="qe-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="qe-a" className={`n ${g('amount') || ''}`} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} onKeyDown={enterTo('save')} /></div>
            <div className="f"><span className="flabel"><B en="How given" ta="எப்படி வந்தது" /></span>{chips<string>(f.advMode, QADV.map((m) => [m[0], m[0], m[1]]), (v) => set('advMode', v), 'advMode')}</div>
            <div className="f"><label htmlFor="qe-n"><B en="Note" ta="குறிப்பு" /></label>{textBox('qe-n', 'note', 'note', undefined, 'Note')}</div>
          </>
        )}

        {type === 'rent' && (rentLoads.length ? (
          <>
            <div className="f">
              <label htmlFor="qe-load"><B en="Which load" ta="எந்த லோடு" /></label>
              <select id="qe-load" value={f.load} onChange={(e) => set('load', +e.target.value)}>
                {rentLoads.map(({ l, i }) => (
                  <option key={i} value={i}>{`${i + 1}. ${l.from || '—'} → ${l.to || '—'} · ${T('Rent', 'வாடகை')} ${inr(num(l.rent))} · ${T('Due', 'பெண்டிங்')} ${inr(Math.max(0, due(s!, i)))}`}</option>
                ))}
              </select>
            </div>
            <div className="f"><label htmlFor="qe-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="qe-a" className={`n ${g('amount') || ''}`} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} onKeyDown={enterTo('save')} /></div>
            <div className="f"><span className="flabel"><B en="How received" ta="எப்படி வந்தது" /></span>{chips<PayMode>(f.payMode, PMODES, (v) => set('payMode', v), 'payMode')}</div>
            <div className="f"><label htmlFor="qe-n"><B en="Remarks" ta="குறிப்பு" /></label>{textBox('qe-n', 'note', 'pnote', T('e.g. Chq 004512, SBI', 'உதா. செக் 004512'), 'Remarks')}</div>
          </>
        ) : <div className="note warn"><B en="This sheet has no load with rent yet. Add the load on the sheet first." ta="இந்த ஷீட்டில் வாடகை லோடு இல்லை. முதலில் லோடு சேர்க்கவும்." /></div>)}

        {cat && (
          <>
            <div className="f"><label htmlFor="qe-d"><B en={cat.place ? 'Location' : 'Details'} ta={cat.place ? 'லோடிங் ஊர்' : 'விவரம்'} /></label>{textBox('qe-d', 'desc', 'c-' + cat.k, undefined, cat.place ? 'Location' : 'Details')}</div>
            <div className="f"><label htmlFor="qe-a"><B en="Amount" ta="அமௌண்ட்" /></label><input id="qe-a" className={`n ${g('amount') || ''}`} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} onKeyDown={enterTo('save')} /></div>
            <div className="f"><span className="flabel"><B en="Paid by" ta="யார் கொடுத்தது" /></span>{byChips}</div>
          </>
        )}

        <div className="f"><label htmlFor="qe-date"><B en="Date" ta="தேதி" /></label><span className={g('date')} style={{ display: 'contents' }}><DateInput id="qe-date" value={f.date} onChange={(v) => set('date', v)} label="Date" /></span></div>

        <div className="err" role="alert">{err}</div>
        <div className="row">
          <button type="button" className="ghost" onClick={() => save(true)}><B en="Save & add another" ta="சேவ் + அடுத்தது" /></button>
          <button type="button" className="btn" onClick={() => save(false)}><B en="Save" ta="சேவ்" /></button>
        </div>
        </>
        )}
      </div>
    </Drawer>
  )
}
