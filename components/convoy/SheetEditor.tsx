'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ADV_MODES, CATS, OTHER_CATS, PMODES, type Cat } from '@/lib/convoy/constants'
import { blankLoad, byNumber, calc, fixedHeads, memoText, monthOf, nextNo, routeFull, suggestions, summaryText, type SheetCalc } from '@/lib/convoy/calc'
import { fmtD, fmtDate, inr, nf, num, T, today } from '@/lib/convoy/format'
import { downloadMemoPdf, downloadPdf } from '@/lib/convoy/pdf'
import { isEmptySheet, OFFICE_CHECKS, progress } from '@/lib/convoy/finish'
import { fillFromLast, lastDieselRate, lastSheetOf, nextSheetFor, truckSheets, warnings } from '@/lib/convoy/smart'
import { openFor } from '@/lib/convoy/drivers'
import type { Sheet } from '@/lib/convoy/types'
import type { CatKey } from '@/lib/convoy/types'
import { useBook } from './BookProvider'
import { DateInput, SuggestInput } from './inputs'
import { QuickAdd, type QuickKind } from './QuickAdd'
import { openQuick } from './QuickEntry'
import { DriverRows, SettlePane } from './Settle'
import { SheetSwitcher } from './SheetSwitcher'
import { B, Drawer, DriverLines, Icon, Modal, Photos, Plate, SecHead, StatusPill, useMedia } from './ui'
import { CollectLines, DriverPop, RentPop } from './Cards'
import { ChangeHistory } from './ChangeHistory'

const getPath = (o: any, p: string): any => p.split('.').reduce((a, k) => a?.[k], o)
function setPath(o: any, p: string, v: unknown) {
  const ks = p.split('.')
  const last = ks.pop()!
  ks.reduce((a, k) => a[k], o)[last] = v
}
const str = (v: unknown) => (v == null ? '' : String(v))

// copy each column heading onto its cells so the narrow (card) layout can label them
function labelTables(root: HTMLElement) {
  root.querySelectorAll('table.grid-in').forEach((t) => {
    const hs = [...t.querySelectorAll('thead th')].map((th) => {
      const first = th.childNodes[0]
      const en = (first && first.nodeType === 3 ? first.textContent : th.textContent)!.trim()
      const ta = th.querySelector('.ta')
      return en + (ta ? ' / ' + ta.textContent!.trim() : '')
    })
    t.querySelectorAll('tbody tr,tfoot tr').forEach((tr) => {
      let c = 0
      ;[...tr.children].forEach((td) => {
        const lab = hs[c]
        const cell = td as HTMLTableCellElement
        if (lab && !cell.classList.contains('sl') && !cell.hasAttribute('colspan') && lab !== '#') cell.dataset.l = lab
        c += cell.colSpan || 1
      })
    })
  })
}

export function SheetEditor({ id }: { id: string }) {
  const { book, mutate, toast, can, session } = useBook()
  const router = useRouter()
  const s = book.sheets.find((x) => x.id === id)
  const root = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string | null>(null)
  const [quick, setQuick] = useState<{ kind: QuickKind; path: string } | null>(null)
  const [copyText, setCopyText] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [memoBusy, setMemoBusy] = useState(false)
  const [settling, setSettling] = useState(false)
  const [missing, setMissing] = useState<string[] | null>(null)
  const [reopen, setReopen] = useState(false)
  const [frozen, setFrozen] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const tilesRef = useRef<HTMLElement>(null)
  const wide = useMedia('(min-width:1700px)')
  const bookNow = useRef(book)
  bookNow.current = book

  // sticky totals bar height (0 when hidden on wide screens) so the + button and page padding clear it; measured on the next frame
  useEffect(() => {
    const el = bar.current
    if (!el) return
    const put = () => document.documentElement.style.setProperty('--totbar-h', getComputedStyle(el).display === 'none' ? '0px' : el.offsetHeight + 'px')
    let f = 0
    const later = () => { cancelAnimationFrame(f); f = requestAnimationFrame(put) }
    const ro = new ResizeObserver(later)
    ro.observe(el)
    window.addEventListener('resize', later)
    later()
    return () => { cancelAnimationFrame(f); ro.disconnect(); window.removeEventListener('resize', later); document.documentElement.style.setProperty('--totbar-h', '0px') }
  }, [id])

  // frozen summary bar: shown while the four total tiles are scrolled out of view
  useEffect(() => {
    const el = tilesRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setFrozen(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(el)
    return () => { io.disconnect(); setFrozen(false) }
  }, [id])

  // a new, untouched sheet starts at the Vehicle box; leaving it untouched removes it
  useEffect(() => {
    const x = bookNow.current.sheets.find((y) => y.id === id)
    if (x && isEmptySheet(x)) document.getElementById('h-veh')?.focus()
    return () => {
      setTimeout(() => {
        if (location.pathname.includes(id)) return
        const y = bookNow.current.sheets.find((z) => z.id === id)
        if (y && isEmptySheet(y)) mutate((b) => { b.sheets = b.sheets.filter((z) => z.id !== id) })
      }, 0)
    }
  }, [id, mutate])

  useLayoutEffect(() => { if (root.current) labelTables(root.current) })
  useEffect(() => {
    if (!focusNext.current || !root.current) return
    const els = [...root.current.querySelectorAll<HTMLElement>(focusNext.current)]
    ;(els.find((e) => e.tagName === 'INPUT' && !e.classList.contains('dt')) || els[0])?.focus()
    focusNext.current = null
  })

  // ---------- drag rows to reorder (mouse and touch) ----------
  const drag = useRef<{ list: string; from: number; to: number; row: HTMLElement; id: number } | null>(null)
  const dgClear = () => root.current?.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'))

  if (!s) {
    return <div className="panel empty"><B en="This trip sheet was not found. It may have been deleted." ta="இந்த ஷீட் இல்லை." /> <button className="link" onClick={() => router.push('/dashboard/sheets')}>← <B en="All trip sheets" ta="எல்லா ஷீட்" /></button></div>
  }
  const r = calc(s)
  const closed = !!s.closed
  // closed sheets, and View only logins, can't change anything
  const locked = closed || !can.edit

  const set = (path: string, v: unknown) => mutate(() => {
    setPath(s, path, v)
    if (path === 'vehicle') {
      s.no = v ? nextNo(String(v), s.id, book.sheets) : ''
      const last = v ? lastSheetOf(String(v), s.id, book.sheets) : undefined
      if (last && fillFromLast(s, last)) toast(`Sheet ${s.no} · filled from the last sheet of this truck / கடைசி ஷீட்டிலிருந்து நிரப்பப்பட்டது`)
      else if (v) toast('Sheet no. / ஷீட் எண் ' + s.no)
    }
    const m = path.match(/^lines\.diesel\.(\d+)\.(litres|rate)$/)
    if (m) {
      const x = s.lines.diesel[+m[1]]
      if (num(x.litres) && num(x.rate)) x.amount = Math.round(num(x.litres) * num(x.rate))
    }
  })
  const addRow = (list: string) => {
    mutate(() => {
      const arr = getPath(s, list) as any[]
      const k = list.split('.').pop() as CatKey
      if (list === 'loads') arr.push(blankLoad())
      else if (/\.payments$/.test(list)) arr.push({ date: today(), mode: 'account', amount: '', note: '' })
      else if (list === 'advances') arr.push({ date: today(), mode: 'GPay', amount: '', note: '' })
      else if (list === 'lines.diesel') arr.push({ date: today(), desc: '', amount: '', by: 'office', litres: '', rate: lastDieselRate(s.vehicle, book.sheets) })
      else arr.push({ date: '', desc: '', amount: '', by: CATS.find((c) => c.k === k)?.by || 'driver', litres: '', rate: '' })
      focusNext.current = `[data-p^="${list}.${arr.length - 1}."]`
    })
  }
  const delRow = (path: string) => {
    const ks = path.split('.')
    const i = +ks.pop()!
    mutate(() => { (getPath(s, ks.join('.')) as any[]).splice(i, 1) })
  }
  const sug = (key: string) => () => suggestions(book.sheets)[key] || []

  // ---------- small field builders ----------
  const inp = (path: string, o: { n?: boolean; ph?: string; al?: string; id?: string; sug?: string; onKeyDown?: React.KeyboardEventHandler<HTMLInputElement> } = {}) => {
    const common = { 'data-p': path } as Record<string, string>
    if (o.sug) {
      return <SuggestInput value={str(getPath(s, path))} onChange={(v) => set(path, v)} source={sug(o.sug)} placeholder={o.ph} label={o.al || path} inputProps={{ id: o.id, ...common }} />
    }
    return (
      <input
        {...common}
        id={o.id}
        value={str(getPath(s, path))}
        onChange={(e) => set(path, e.target.value)}
        className={o.n ? 'n' : undefined}
        inputMode={o.n ? 'decimal' : undefined}
        placeholder={o.ph}
        aria-label={o.al || path}
        onKeyDown={o.onKeyDown}
      />
    )
  }
  const date = (path: string, al: string, id?: string) => (
    <span data-p={path} style={{ display: 'contents' }}><DateInput id={id} value={str(getPath(s, path))} onChange={(v) => set(path, v)} label={al} /></span>
  )
  const bySel = (path: string, al: string) => (
    <select data-p={path} aria-label={al} value={getPath(s, path)} onChange={(e) => set(path, e.target.value)}>
      <option value="driver">{T('Driver', 'டிரைவர்')}</option>
      <option value="office">{T('Office', 'ஆபிஸ்')}</option>
    </select>
  )
  const pick = (path: 'vehicle' | 'driver' | 'driver2' | 'cleaner', kind: QuickKind, id: string) => {
    const val = s[path]
    const opts: [string, string][] = kind === 'vehicle'
      ? book.vehicles.map((v) => [v.reg, v.reg + (v.model ? ' · ' + v.model : '')])
      : book.people.filter((p) => kind === 'cleaner' || p.role === 'driver').map((p) => [p.name, p.name + (kind === 'cleaner' && p.role === 'driver' ? ' (driver)' : '')])
    const has = !val || opts.some((o) => o[0] === val)
    const ph = kind === 'vehicle' ? T('Select vehicle', 'வண்டி தேர்வு') : path === 'driver' ? T('Select driver', 'டிரைவர் தேர்வு') : T('None', 'இல்லை')
    const add = kind === 'vehicle' ? T('+ Add new vehicle', 'புதிய வண்டி') : kind === 'cleaner' ? T('+ Add new cleaner', 'புதிய கிளீனர்') : T('+ Add new driver', 'புதிய டிரைவர்')
    return (
      <select className="pick" id={id} value={val} onChange={(e) => {
        if (e.target.value === '__add') { setQuick({ kind, path }); return }
        set(path, e.target.value)
      }}>
        <option value="">{ph}</option>
        {opts.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}
        {!has && <option value={val}>{val}</option>}
        <option value="__add">{add}</option>
      </select>
    )
  }
  const F = (en: string, ta: string, html: React.ReactNode, f?: string) => (
    <div className="f"><label htmlFor={f}>{en} <span className="ta">{ta}</span></label>{html}</div>
  )
  const grip = (path: string) => <span className="grip" data-drag={path} aria-label="Drag to move row" title="Drag to move">⠿</span>
  const del = (path: string, al: string) => <button type="button" className="rowdel" onClick={() => delRow(path)} aria-label={al}>×</button>
  const photo = (base: string) => <Photos ids={(getPath(s, base + '.photos') as string[] | undefined) || []} readOnly={locked} onChange={(ids) => set(base + '.photos', ids)} />

  // ---------- header ----------
  const sk = num(s.startKm)
  const ek = num(s.endKm)
  const kmAuto = !!(sk && ek)
  const hdr = (
    <div className="hdr">
      {F('Sheet no. (auto)', 'ஷீட் எண் (தானாக)', <input id="h-no" value={s.no} readOnly placeholder={T('Select vehicle first', 'முதலில் வண்டி')} style={{ fontFamily: 'var(--mono)', fontWeight: 600 }} />, 'h-no')}
      {F('Memo number', 'மெமோ நம்பர்', inp('paperNo', { al: 'Memo number', id: 'h-pno', ph: T('Optional', 'தேவைப்பட்டால்') }), 'h-pno')}
      {F('Vehicle', 'வண்டி எண்', pick('vehicle', 'vehicle', 'h-veh'), 'h-veh')}
      {F('Driver 1', 'டிரைவர் 1', pick('driver', 'driver', 'h-d1'), 'h-d1')}
      {F('Driver 2', 'டிரைவர் 2', pick('driver2', 'driver', 'h-d2'), 'h-d2')}
      {F('Cleaner', 'கிளீனர்', pick('cleaner', 'cleaner', 'h-cl'), 'h-cl')}
      {F('From date', 'ஸ்டார்ட் தேதி', date('from', 'From date', 'h-from'), 'h-from')}
      {F('To date', 'எண்ட் தேதி', date('to', 'To date', 'h-to'), 'h-to')}
      {F('Commission %', 'கமிஷன் %', inp('commPct', { n: true, id: 'h-cp', al: 'Commission percent' }), 'h-cp')}
      {F('Driver bata %', 'டிரைவர் படி %', inp('bataPct', { n: true, id: 'h-bp', al: 'Driver bata percent' }), 'h-bp')}
      {F('Start km', 'ஸ்டார்ட் கி.மீ', inp('startKm', { n: true, id: 'h-sk', al: 'Start km' }), 'h-sk')}
      {F('End km', 'எண்ட் கி.மீ', inp('endKm', { n: true, id: 'h-ek', al: 'End km' }), 'h-ek')}
      {F('Total km', 'மொத்த கி.மீ', <>
        {kmAuto
          ? <input id="h-tk" className="n" readOnly tabIndex={-1} value={nf(ek - sk)} aria-label="Total km" />
          : inp('totalKm', { n: true, id: 'h-tk', al: 'Total km' })}
        <span className="note">{kmAuto
          ? ek < sk ? <span className="bad"><B en="End km is less than start km" ta="எண்ட் கி.மீ குறைவாக உள்ளது" /></span> : <B en="End km − start km" ta="எண்ட் − ஸ்டார்ட்" />
          : <B en="Fills in when start and end km are typed" ta="ஸ்டார்ட், எண்ட் கி.மீ போட்டால் தானாக வரும்" />}</span>
      </>, 'h-tk')}
    </div>
  )

  // ---------- loads ----------
  const loadPill = (i: number) => {
    const l = s.loads[i]
    const rent = num(l.rent)
    const got = (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
    const left = rent - got
    const pill = !rent ? null : left <= 0
      ? <span className="pill ok"><B en="Received" ta="வந்தது" /></span>
      : <span className={`pill ${got ? 'info' : 'warn'}`}>{got ? <B en="Part" ta="கொஞ்சம் வந்தது" /> : <B en="Pending" ta="வரவில்லை" />}</span>
    return { pill, left, rent, got }
  }
  const loads = (
    <div className="panel s-green" id="sec-loads">
      <SecHead icon="truck" en="Loads and rent" ta="லோடு / வாடகை" meta={inr(r.rent)} />
      <div className="tblwrap">
        <table className="grid-in loads-t">
          <colgroup>
            <col className="c-sl" /><col className="c-date" /><col /><col /><col /><col /><col className="c-ton" /><col className="c-pt" />
            <col className="c-rent" /><col className="c-rcv" /><col className="c-amt" /><col className="c-amt" /><col className="c-amt" /><col className="c-del" />
          </colgroup>
          <thead><tr>
            <th className="sl">No.<span className="ta">எண்</span></th><th>Date<span className="ta">தேதி</span></th><th>From<span className="ta">லோடிங் ஊர்</span></th>
            <th>To<span className="ta">அன்லோடிங் ஊர்</span></th><th>Party<span className="ta">பார்ட்டி</span></th><th>Goods<span className="ta">லோடு</span></th><th className="num">Ton<span className="ta">டன்</span></th>
            <th className="num">₹ per ton<span className="ta">டன் விலை</span></th><th className="num">Rent<span className="ta">வாடகை</span></th>
            <th>Rent received<span className="ta">வந்த வாடகை</span></th><th className="num">Comm.<span className="ta">கமிஷன்</span></th>
            <th className="num">Loading<span className="ta">லோடிங்</span></th><th className="num">Unload<span className="ta">அன்லோடிங்</span></th><th />
          </tr></thead>
          <tbody>
            {s.loads.map((l, i) => {
              const { rent, got } = loadPill(i)
              return (
                <tr key={i} data-row={`loads.${i}`}>
                  <td className="sl">{grip(`loads.${i}`)}{i + 1}.</td>
                  <td>{date(`loads.${i}.date`, 'Load date')}</td>
                  <td>{inp(`loads.${i}.from`, { ph: T('From', 'லோடிங் ஊர்'), al: 'From', sug: 'place' })}</td>
                  <td>{inp(`loads.${i}.to`, { ph: T('To', 'அன்லோடிங் ஊர்'), al: 'To', sug: 'place' })}</td>
                  <td>{inp(`loads.${i}.party`, { ph: T('Party', 'பார்ட்டி'), al: 'Party', sug: 'party' })}</td>
                  <td>{inp(`loads.${i}.goods`, { ph: T('Goods', 'லோடு'), al: 'Goods', sug: 'goods' })}</td>
                  <td>{inp(`loads.${i}.ton`, { n: true, al: 'Tons' })}</td>
                  <td>{inp(`loads.${i}.perTon`, { n: true, al: 'Rupees per ton' })}</td>
                  <td>{inp(`loads.${i}.rent`, { n: true, al: 'Rent' })}</td>
                  <td>{rent || got ? <RentPop s={s} load={i}><RentGot rent={rent} got={got} /></RentPop> : null}</td>
                  <td className="num">{nf(Math.round((num(l.rent) * r.commPct) / 100))}</td>
                  <td>{inp(`loads.${i}.loading`, { n: true, al: 'Loading' })}</td>
                  <td>{inp(`loads.${i}.unloading`, { n: true, al: 'Unloading' })}</td>
                  <td>{del(`loads.${i}`, 'Remove load')}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr>
            <td colSpan={6}><B en="Total" ta="மொத்தம்" /></td>
            <td className="num">{r.tons ? r.tons.toFixed(2).replace(/\.00$/, '') + ' T' : ''}</td>
            <td />
            <td className="num">{nf(r.rent)}</td>
            <td>{r.rent || r.accRecv + r.drvRecv ? <RentPop s={s} load="all"><RentGot rent={r.rent} got={r.accRecv + r.drvRecv} /></RentPop> : null}</td>
            <td className="num">{nf(r.comm)}</td><td className="num">{nf(r.loading)}</td><td className="num">{nf(r.unloading)}</td><td />
          </tr></tfoot>
        </table>
      </div>
      <div className="secfoot">
        <button type="button" className="ghost" onClick={() => addRow('loads')}><B en="Add load" ta="லோடு சேர்" /></button>
        <span className="note"><B en={`Commission is ${r.commPct}% of rent and goes to the driver (like bata) · if the party cut it, enter that as a Driver rent collection with remark COMM · change % in Sheet details`} ta={`கமிஷன் வாடகையில் ${r.commPct}%`} /></span>
      </div>
      <div className="byset">
        <span className="note"><B en="Who paid these from trip cash?" ta="டிரிப் பணத்தில் யார் கொடுத்தது?" /></span>
        <label><B en="Loading" ta="லோடிங்" /> {bySel('loadBy', 'Loading paid by')}</label>
        <label><B en="Unloading" ta="அன்லோடிங்" /> {bySel('unloadBy', 'Unloading paid by')}</label>
      </div>
    </div>
  )

  // ---------- rent payments ----------
  const payments = (
    <div className="panel pay s-dgreen">
      <SecHead icon="rupee" en="Rent payments" ta="வாடகை வசூல்" meta={<>{inr(r.accRecv + r.drvRecv)} / {inr(r.rent)}</>} />
      {s.loads.length ? s.loads.map((l, i) => {
        const ps = l.payments || []
        const { pill, left, rent } = loadPill(i)
        return (
          <div className="pblock" key={i}>
            <div className="phead">
              <span className="pno">{i + 1}.</span>
              <span className="proute">{l.from || '—'} → {l.to || '—'}{l.date && <> <span className="note">{fmtDate(l.date)}</span></>}</span>
              <span className="num prent"><B en="Rent" ta="வாடகை" /> {inr(rent)}</span>
              <span>{pill}{rent > 0 && left > 0 && <> <span className="note"><B en="Due" ta="பெண்டிங்" /> {inr(left)}</span></>}{left < 0 && <> <span className="note bad"><B en="More than rent" ta="வாடகையை விட அதிகம்" /> {inr(-left)}</span></>}</span>
            </div>
            {ps.length > 0 && (
              <div className="tblwrap">
                <table className="grid-in">
                  <thead><tr>
                    <th className="sl">No.<span className="ta">எண்</span></th><th>Date<span className="ta">தேதி</span></th><th>How received<span className="ta">எப்படி வந்தது</span></th>
                    <th className="num">Amount<span className="ta">அமௌண்ட்</span></th><th>Remarks (cheque no., date, bank)<span className="ta">குறிப்பு (செக் எண், தேதி, வங்கி)</span></th><th>Photo<span className="ta">போட்டோ</span></th><th />
                  </tr></thead>
                  <tbody>
                    {ps.map((p, j) => {
                      const base = `loads.${i}.payments.${j}`
                      return (
                        <tr key={j} data-row={base}>
                          <td className="sl">{grip(base)}{j + 1}.</td>
                          <td style={{ minWidth: 120 }}>{date(`${base}.date`, 'Payment date')}</td>
                          <td style={{ minWidth: 170 }}>
                            <select data-p={`${base}.mode`} aria-label="How received" value={p.mode} onChange={(e) => set(`${base}.mode`, e.target.value)}>
                              {PMODES.map((m) => <option key={m[0]} value={m[0]}>{T(m[1], m[2])}</option>)}
                            </select>
                          </td>
                          <td style={{ minWidth: 100 }}>{inp(`${base}.amount`, { n: true, ph: '0', al: 'Amount received' })}</td>
                          <td style={{ minWidth: 220 }}>{inp(`${base}.note`, { ph: T('e.g. Chq 004512, 12/9, SBI', 'உதா. செக் 004512, SBI'), al: 'Remarks', sug: 'pnote' })}</td>
                          <td>{photo(base)}</td>
                          <td>{del(base, 'Remove payment')}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="secfoot">
              <button type="button" className="ghost" onClick={() => addRow(`loads.${i}.payments`)}><B en="Add payment" ta="வசூல் சேர்" /></button>
              {rent > 0 && left > 0 && (
                <button type="button" className="link" onClick={() => {
                  mutate(() => { l.payments = l.payments || []; l.payments.push({ date: today(), mode: 'account', amount: left, note: '' }) })
                  toast('Marked received / வந்தது')
                }}><B en="Mark rest received in account" ta="பேலன்ஸ் அக்கவுண்டில் வந்தது" /></button>
              )}
            </div>
          </div>
        )
      }) : <div className="empty"><B en="Add a load first. Each load appears here for its payments." ta="முதலில் லோடு சேர்க்கவும்." /></div>}
      <div className="note" style={{ padding: '8px 16px 12px' }}><B en="Cash the driver collects is added to his advance by itself." ta="டிரைவர் வாங்கிய வாடகை பணம் அவர் அட்வான்ஸில் தானாக சேரும்." /></div>
    </div>
  )

  // ---------- diesel ----------
  const diesel = (
    <div className="panel s-orange" id="sec-diesel">
      <SecHead icon="fuel" en="Diesel" ta="டீசல்" meta={<>{nf(r.litres)} L · {inr(r.cat.diesel)}{r.mileage ? ' · ' + r.mileage.toFixed(2) + ' km/L' : ''}</>} />
      <div className="tblwrap">
        <table className="grid-in">
          <thead><tr>
            <th className="sl">No.<span className="ta">எண்</span></th><th>Date<span className="ta">தேதி</span></th><th>Place<span className="ta">ஊர்</span></th>
            <th className="num">Litres<span className="ta">லிட்டர்</span></th><th className="num">Rate<span className="ta">விலை</span></th>
            <th className="num">Amount<span className="ta">அமௌண்ட்</span></th><th>Paid by<span className="ta">யார் கொடுத்தது</span></th><th>Bill<span className="ta">பில்</span></th><th />
          </tr></thead>
          <tbody>
            {(s.lines.diesel || []).map((_, i) => {
              const base = `lines.diesel.${i}`
              return (
                <tr key={i} data-row={base}>
                  <td className="sl">{grip(base)}{i + 1}.</td>
                  <td style={{ minWidth: 128 }}>{date(`${base}.date`, 'Diesel date')}</td>
                  <td style={{ minWidth: 110 }}>{inp(`${base}.desc`, { ph: T('Bunk / place', 'பங்க் / ஊர்'), al: 'Place', sug: 'dplace' })}</td>
                  <td style={{ minWidth: 70 }}>{inp(`${base}.litres`, { n: true, al: 'Litres' })}</td>
                  <td style={{ minWidth: 70 }}>{inp(`${base}.rate`, { n: true, al: 'Rate' })}</td>
                  <td style={{ minWidth: 96 }}>{inp(`${base}.amount`, { n: true, al: 'Amount' })}</td>
                  <td style={{ minWidth: 110 }}>{bySel(`${base}.by`, 'Paid by')}</td>
                  <td>{photo(base)}</td>
                  <td>{del(base, 'Remove diesel line')}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr>
            <td colSpan={3}><B en="Total" ta="மொத்தம்" /></td>
            <td className="num">{nf(r.litres)} L</td><td /><td className="num">{nf(r.cat.diesel)}</td>
            <td colSpan={3} className="note">{r.catDriver.diesel ? `Driver cash / டிரைவர் கேஷ் ${inr(r.catDriver.diesel)}` : ''}</td>
          </tr></tfoot>
        </table>
      </div>
      <div className="secfoot">
        <button type="button" className="ghost" onClick={() => addRow('lines.diesel')}><B en="Add fill" ta="டீசல் சேர்" /></button>
        <span className="note"><B en="Amount fills in from litres × rate" ta="லிட்டர் × விலை = அமௌண்ட்" /></span>
      </div>
    </div>
  )

  // ---------- RTO, PC, toll and the other heads ----------
  const catPanel = (c: Cat) => {
    const ls = s.lines[c.k] || []
    const pl = c.place
    const dp = r.catDriver[c.k]
    const op = r.cat[c.k] - dp
    return (
      <div className="panel s-red" key={c.k}>
        <SecHead icon="receipt" en={c.en} ta={c.ta} meta={r.cat[c.k] ? inr(r.cat[c.k]) : ''} />
        {ls.length > 0 && (
          <div className="lrows grid-in">
            <div className="lr lh"><span className="sl">#</span><span>{pl ? <B en="Location" ta="இடம்" /> : <B en="Details" ta="விவரம்" />}</span><span className="num"><B en="Amount" ta="அமௌண்ட்" /></span><span><B en="Paid by" ta="யார் கொடுத்தது" /></span><span><B en="Bill" ta="பில்" /></span><span /></div>
            {ls.map((_, i) => {
              const base = `lines.${c.k}.${i}`
              return (
                <div className="lr" key={i} data-row={base}>
                  <span className="sl">{grip(base)}{i + 1}.</span>
                  {inp(`${base}.desc`, { ph: pl ? T('Location', 'இடம்') : T('Details', 'விவரம்'), al: c.en + ' ' + (pl ? 'location' : 'details'), sug: 'c-' + c.k })}
                  {inp(`${base}.amount`, {
                    n: true, ph: '0', al: c.en + ' amount',
                    onKeyDown: (e) => {
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      if (i === ls.length - 1) addRow(`lines.${c.k}`)
                      else root.current?.querySelector<HTMLInputElement>(`[data-p="lines.${c.k}.${i + 1}.desc"]`)?.focus()
                    },
                  })}
                  {bySel(`${base}.by`, 'Paid by')}
                  <span className="lph">{photo(base)}</span>
                  {del(base, 'Remove line')}
                </div>
              )
            })}
            <div className="lr lt">
              <span /><span><B en={'Total ' + c.en} ta={c.ta + ' மொத்தம்'} /></span>
              <span className="num">{inr(r.cat[c.k])}</span>
              <span className="note" style={{ gridColumn: '4/7' }}>{[dp ? 'Driver / டிரைவர் ' + inr(dp) : '', op ? 'Office / ஆபிஸ் ' + inr(op) : ''].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
        )}
        <div className="secfoot">
          <button type="button" className="ghost" onClick={() => addRow(`lines.${c.k}`)}>{pl ? <B en="Add location" ta="இடம் சேர்" /> : <B en={'Add ' + c.en.toLowerCase()} ta={c.ta + ' சேர்'} />}</button>
          {ls.length > 0 && <span className="note"><B en="Enter on amount adds the next row" ta="Enter அழுத்தினால் அடுத்த வரி" /></span>}
        </div>
      </div>
    )
  }

  // ---------- bata ----------
  const bata = (
    <div className="panel s-purple">
      <SecHead icon="person" en="Bata" ta="படி" meta={inr(r.bata + r.cleanerBata)} />
      <div className="fixed">
        {F('Driver bata', 'டிரைவர் படி', <>
          <input id="h-bata" className="n" readOnly tabIndex={-1} value={nf(r.bata)} style={{ fontWeight: 600 }} aria-label="Driver bata" />
          <span className="note"><B en={`${r.bataPct}% of rent · change % in Sheet details`} ta={`வரவில் ${r.bataPct}% · % மாற்ற ஷீட் விவரம் பார்க்கவும்`} /></span>
        </>, 'h-bata')}
        {F('Cleaner bata', 'கிளீனர் படி', inp('cleanerBata', { n: true, id: 'h-cb', al: 'Cleaner bata' }), 'h-cb')}
        {F('Extra to driver', 'கூடுதல் (டிரைவர் கணக்கு மட்டும்)', inp('driverExtra', { n: true, id: 'h-dx', al: 'Extra to driver' }), 'h-dx')}
      </div>
    </div>
  )

  // ---------- advances ----------
  const advances = (
    <div className="panel adv s-purple">
      <SecHead icon="person" en="Advance to driver" ta="அட்வான்ஸ் (AD)" meta={inr(r.advance)} metaId="t-adv" />
      <div className="tblwrap">
        {(s.advances.length > 0 || r.drvRecv > 0) && (
          <table className="grid-in">
            <thead><tr>
              <th className="sl">No.<span className="ta">எண்</span></th><th>Date<span className="ta">தேதி</span></th><th>Mode<span className="ta">முறை</span></th>
              <th>Note<span className="ta">குறிப்பு</span></th><th className="num">Amount<span className="ta">அமௌண்ட்</span></th><th />
            </tr></thead>
            <tbody>
              {s.advances.map((a, i) => {
                const base = `advances.${i}`
                return (
                  <tr key={i} data-row={base}>
                    <td className="sl">{grip(base)}{i + 1}.</td>
                    <td style={{ minWidth: 128 }}>{date(`${base}.date`, 'Advance date')}</td>
                    <td style={{ minWidth: 170 }}>
                      <select data-p={`${base}.mode`} aria-label="Mode" value={a.mode} onChange={(e) => set(`${base}.mode`, e.target.value)}>
                        {ADV_MODES.map((m) => <option key={m[0]} value={m[0]}>{T(m[0], m[1])}</option>)}
                        {!ADV_MODES.some((m) => m[0] === a.mode) && <option value={a.mode}>{a.mode}</option>}
                      </select>
                    </td>
                    <td style={{ minWidth: 120 }}>{inp(`${base}.note`, { ph: T('Note', 'குறிப்பு'), al: 'Note', sug: 'note' })}</td>
                    <td style={{ minWidth: 96 }}>{inp(`${base}.amount`, { n: true, al: 'Amount' })}</td>
                    <td>{del(base, 'Remove advance')}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot><tr className="drv">
              <td colSpan={4}><span className="c-purple"><B en="Rent he collected" ta="டிரைவர் வாடகை வாங்கியது" /></span> <span className="note"><B en={`from loads ${s.loads.map((l, i) => (l.payments || []).some((p) => p.mode === 'driver' && num(p.amount)) ? i + 1 : 0).filter(Boolean).join(', ') || '—'} (tap for details)`} ta="லோடு" /></span></td>
              <td className="num"><DriverPop s={s}><span className="c-purple">{inr(r.drvRecv)}</span></DriverPop></td><td />
            </tr></tfoot>
          </table>
        )}
      </div>
      <div className="secfoot">
        <button type="button" className="ghost" onClick={() => addRow('advances')}><B en="Add advance" ta="அட்வான்ஸ் சேர்" /></button>
        <span className="note"><B en="Rent the driver collects is entered in Rent payments and added here by itself" ta="டிரைவர் வாங்கிய வாடகை, வாடகை வசூல் பகுதியில் போட்டால் இங்கே தானாக சேரும்" /></span>
      </div>
      <div className="ledger">
        <div className="r"><span><B en="GPay / cash advances" ta="ஜிபே / கேஷ் அட்வான்ஸ்" /></span><span className="num">{inr(r.advManual)}</span></div>
        <div className="r"><span><B en="Rent collected by driver (from loads)" ta="டிரைவர் வாடகை வாங்கியது (லோடு)" /></span><span className="num"><DriverPop s={s}><span className="c-purple">{inr(r.drvRecv)}</span></DriverPop></span></div>
        <CollectLines s={s} />
        <div className="r tot"><span><B en="Total advance" ta="மொத்த அட்வான்ஸ்" /></span><span className="num">{inr(r.advance)}</span></div>
      </div>
    </div>
  )

  // ---------- header actions ----------
  const pdf = async () => {
    setPdfBusy(true)
    try {
      await downloadPdf(s)
      toast('PDF saved / PDF சேவ் ஆனது')
    } catch (e) {
      console.error('PDF failed', e)
      toast('Could not make the PDF / PDF உருவாக்க முடியவில்லை')
    } finally {
      setPdfBusy(false)
    }
  }
  const copyOut = (text: string) => {
    if (!navigator.clipboard) { setCopyText(text); return }
    navigator.clipboard.writeText(text).then(() => toast('Copied / காப்பி ஆனது'), () => setCopyText(text))
  }
  const copy = () => copyOut(summaryText(s))
  const copyMemo = () => copyOut(memoText(s))
  const memoPdf = async () => {
    setMemoBusy(true)
    try {
      await downloadMemoPdf(s)
      toast('Driver memo saved / டிரைவர் மெமோ சேவ் ஆனது')
    } catch (e) {
      console.error('Memo PDF failed', e)
      toast('Could not make the PDF / PDF உருவாக்க முடியவில்லை')
    } finally {
      setMemoBusy(false)
    }
  }
  const nextSheet = () => {
    const c = nextSheetFor(s, book.sheets)
    mutate((b) => { b.sheets.push(c) })
    router.push(`/dashboard/sheets/${c.id}`)
    toast('New sheet for the same vehicle / அதே வண்டிக்கு புதிய ஷீட்')
  }
  const deleteSheet = () => {
    mutate((b) => { b.sheets = b.sheets.filter((x) => x.id !== s.id) })
    router.push('/dashboard/sheets')
    toast('Sheet deleted / ஷீட் டெலீட் ஆனது')
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>('.grip')
    if (!h) return
    e.preventDefault()
    const ks = h.dataset.drag!.split('.')
    const from = +ks.pop()!
    const row = h.closest<HTMLElement>('[data-row]')!
    drag.current = { list: ks.join('.'), from, to: from, row, id: e.pointerId }
    row.classList.add('dragging')
    document.body.classList.add('is-dragging')
    try { h.setPointerCapture(e.pointerId) } catch { /* not supported */ }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    e.preventDefault()
    const rows = [...root.current!.querySelectorAll<HTMLElement>('[data-row]')].filter((x) => {
      const k = x.dataset.row!.split('.'); k.pop(); return k.join('.') === d.list
    })
    let to = rows.length - 1
    for (let i = 0; i < rows.length; i++) {
      const b = rows[i].getBoundingClientRect()
      if (e.clientY < b.top + b.height / 2) { to = i; break }
    }
    dgClear()
    const rb = rows[to].getBoundingClientRect()
    const before = e.clientY < rb.top + rb.height / 2
    rows[to].classList.add(before ? 'drop-before' : 'drop-after')
    let idx = before ? to : to + 1
    if (idx > d.from) idx--
    d.to = idx
    if (e.clientY < 60) window.scrollBy(0, -12)
    else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12)
  }
  const onPointerEnd = (e: React.PointerEvent, cancel = false) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = null
    dgClear()
    d.row.classList.remove('dragging')
    document.body.classList.remove('is-dragging')
    if (cancel || d.to === d.from) return
    mutate(() => {
      const arr = getPath(s, d.list) as any[]
      const [it] = arr.splice(d.from, 1)
      arr.splice(d.to, 0, it)
    })
    toast('Row moved / வரி மாற்றப்பட்டது')
  }

  // ---------- Enter: apply, flash green, go to the next typing box in the same section ----------
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.defaultPrevented) return
    const el = e.target as HTMLInputElement
    if (el.tagName !== 'INPUT' || el.readOnly || el.classList.contains('dt')) return
    e.preventDefault()
    el.classList.remove('flash')
    void el.offsetWidth
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 700)
    const box = [...(el.closest('.panel')?.querySelectorAll<HTMLInputElement>('input:not([readonly]):not(.dt)') || [])]
    const next = box[box.indexOf(el) + 1]
    if (next) { next.focus(); next.select() } else el.blur()
  }

  // ---------- empty expense heads fold into one "More expenses" card ----------
  // Toll, RTO, PC and Other are always open (from a new sheet on); Extra bata, Naka, Workshop fold until used
  const ALWAYS = ['toll', 'rto', 'pc', 'other']
  const ordered = [...ALWAYS.map((k) => OTHER_CATS.find((c) => c.k === k)!), ...OTHER_CATS.filter((c) => !ALWAYS.includes(c.k))]
  const shownCats = ordered.filter((c) => ALWAYS.includes(c.k) || (s.lines[c.k] || []).length)
  const emptyCats = ordered.filter((c) => !shownCats.includes(c))
  const more = emptyCats.length > 0 && (
    <div className="panel s-red">
      <SecHead icon="receipt" en="More expenses" ta="மேலும் செலவு" />
      <div className="addchips">
        {emptyCats.map((c) => (
          <button type="button" key={c.k} className="addchip" onClick={() => addRow(`lines.${c.k}`)}>+ <B en={c.en} ta={c.ta} /></button>
        ))}
      </div>
    </div>
  )

  // ---------- warnings for this sheet (only this truck's sheets are looked at) ----------
  const mine = warnings(s.vehicle ? truckSheets(s.vehicle, book.sheets) : [s]).filter((w) => w.sheetId === s.id && w.kind !== 'ready')
  const check = mine.length > 0 && (
    <div className="panel s-orange">
      <SecHead icon="warn" en="Check this sheet" ta="இந்த ஷீட்டை செக் செய்யவும்" meta={mine.length} />
      <ul className="warns">
        {mine.map((w, i) => (
          <li key={i} className={w.lvl}><b><B en={w.en} ta={w.ta} /></b><span className="note">{w.detail}</span></li>
        ))}
      </ul>
    </div>
  )

  // ---------- a driver balance still open on an earlier sheet: offer to carry it here ----------
  const prevOpen = !locked && !s.settled && s.driver ? openFor(s.driver, s, book.sheets) : []
  const carryAmt = prevOpen.reduce((a, x) => a + calc(x).settle, 0)
  const carryHere = () => {
    mutate(() => {
      prevOpen.forEach((x) => {
        const v = calc(x).settle
        s.advances.unshift({ date: today(), mode: 'Carried balance', amount: -v, note: `From sheet ${x.no || x.vehicle}` })
        x.settled = true
        x.settledAt = today()
        x.carriedTo = s.id
      })
    })
    toast(`${inr(Math.abs(carryAmt))} carried here / இந்த ஷீட்டுக்கு மாற்றப்பட்டது`)
  }
  const carry = prevOpen.length > 0 && (
    <div className="panel s-purple carry">
      <SecHead icon="person" en="Driver balance from earlier sheets" ta="முந்தைய ஷீட் பெண்டிங்" meta={inr(carryAmt)} />
      <div className="carry-b">
        <span className="note">
          <B en={`${s.driver} has ${carryAmt >= 0 ? 'to be paid' : 'to return'} ${inr(Math.abs(carryAmt))} from sheet ${prevOpen.map((x) => x.no || x.vehicle).join(', ')} (not settled). Carry it here as a “Carried balance” advance line?`} ta="முந்தைய ஷீட் பெண்டிங்கை இங்கே அட்வான்ஸ் வரியாக மாற்றவா?" />
        </span>
        <button type="button" className="ghost" onClick={carryHere}><B en="Carry it here" ta="இங்கே மாற்று" /></button>
      </div>
    </div>
  )

  // ---------- finish: app check + office check, then close ----------
  const pg = progress(s, r)
  const appOk = pg.appDone === pg.app.length
  const offOk = pg.officeDone === OFFICE_CHECKS.length
  const flashTo = (sel: string) => {
    const el = document.querySelector<HTMLElement>(sel)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.remove('flash-o', 'flash-b')
    void el.offsetWidth
    el.classList.add(sel === '#fin-close' ? 'flash-b' : 'flash-o')
    setTimeout(() => el.classList.remove('flash-o', 'flash-b'), 1800)
  }
  const missingList = () => [
    ...pg.app.filter((c) => !c.ok).map((c) => `${c.en} / ${c.ta}`),
    ...(offOk ? [] : [`Office check: ${OFFICE_CHECKS.length - pg.officeDone} of ${OFFICE_CHECKS.length} not ticked / ஆபிஸ் செக்: ${OFFICE_CHECKS.length - pg.officeDone} டிக் போடவில்லை`]),
  ]
  /** Finish ↓ and "Next: finish the sheet below": the message when anything is missing, else go to Close sheet. */
  const toFinish = () => (pg.complete ? flashTo('#fin-close') : setMissing(missingList()))
  const firstUndone = () => {
    const a = pg.app.find((c) => !c.ok)
    const o = OFFICE_CHECKS.find((c) => !s.checks?.[c.k])
    flashTo(a ? `#fin-${a.k}` : o ? `#fin-o-${o.k}` : '#fin-close')
  }
  const closeSheet = () => {
    if (!pg.complete) { setMissing(missingList()); return }
    mutate(() => { s.closed = true; s.closedAt = today(); s.closedBy = session.user.full_name })
    toast(`Sheet ${s.no || ''} closed · profit added to Accounts / ஷீட் க்ளோஸ் ஆச்சு`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const doReopen = () => {
    mutate(() => { s.closed = false; s.closedAt = ''; s.closedBy = '' })
    setReopen(false)
    toast('Sheet reopened · its Accounts line is removed / ஷீட் ரீஓப்பன் ஆனது')
  }
  const tick = (k: string, v: boolean) => mutate(() => { s.checks = { ...(s.checks || {}), [k]: v } })
  const appAction = (k: string) => {
    if (!can.edit) return null
    if (k === 'rent') return <button type="button" className="ghost" onClick={() => openQuick('rent')}><B en="Enter rent received" ta="வந்த வாடகை போடு" /></button>
    if (k === 'settled') return <button type="button" className="ghost" onClick={() => setSettling(true)}><B en="Settle with driver" ta="டிரைவர் கணக்கு செட்டில்" /></button>
    if (k === 'dates') {
      return <button type="button" className="ghost" onClick={() => {
        const el = document.getElementById(s.from ? 'h-to' : 'h-from')
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus({ preventScroll: true })
      }}><B en="Add date" ta="தேதி போடு" /></button>
    }
    return null
  }
  const done = pg.appDone + pg.officeDone
  const all = pg.app.length + OFFICE_CHECKS.length
  const reopenBtn = can.owner
    ? <button type="button" className="ghost" onClick={() => setReopen(true)}><B en="Reopen sheet" ta="ஷீட் ரீஓப்பன்" /></button>
    : <span className="note"><B en="Only the owner can reopen" ta="ஓனர் மட்டும் ரீஓப்பன் செய்ய முடியும்" /></span>
  const finish = (
    <section className="panel s-green fin" id="finish">
      <SecHead icon="flag" en="Finish this trip sheet" ta="டிரிப் ஷீட்டை முடிக்க" meta={closed ? <span className="ok">✓ <B en="Closed" ta="க்ளோஸ் ஆச்சு" /></span> : <span className={pg.complete ? 'ok' : 'warn'}>{done}/{all}</span>} />
      {closed ? (
        <div className="fin-closed">
          <i className="okdot" aria-hidden="true">✓</i>
          <div>
            <b><B en={`Closed on ${fmtDate(s.closedAt || '')}${s.closedBy ? ' by ' + s.closedBy : ''}`} ta="க்ளோஸ் ஆச்சு" /></b>
            <div className="note"><B en={`App check ${pg.appDone}/${pg.app.length} and Office check ${pg.officeDone}/${OFFICE_CHECKS.length} were complete — the trip accounts tally. The profit is in Accounts.`} ta="இரண்டு செக்கும் முடிந்தது." /></div>
          </div>
          {reopenBtn}
        </div>
      ) : (
        <>
          <p className="fin-intro note">
            <B en="Two-way check: the app checks every payment by itself; the office ticks its own checks against the bills and the paper sheet. The sheet closes only when both are complete." ta="க்ளோஸ் செய்யும் முன் இரண்டு செக்: ஆப் எல்லா பணத்தையும் தானாக செக் செய்யும்; நீங்கள் பில், பேப்பர் ஷீட்டோடு செக் பண்ணி டிக் போடவும். இரண்டும் முடிந்தால் தான் ஷீட் க்ளோஸ் ஆகும்." />
          </p>
          <div className="fin-cols">
            <div className="fin-col">
              <div className="fin-h"><b>1 · <B en="App check" ta="ஆப் செக்" /></b><span className={`cnt ${appOk ? 'ok' : 'warn'}`}>{pg.appDone}/{pg.app.length}</span></div>
              <div className="note"><B en="Checked automatically from the entries above" ta="மேலே போட்டதை வைத்து ஆப் தானாக செக் செய்யும்" /></div>
              <ul className="fin-list">
                {pg.app.map((c) => (
                  <li key={c.k} id={`fin-${c.k}`} className={c.ok ? 'is-ok' : 'is-no'}>
                    <i aria-hidden="true">{c.ok ? '✓' : '!'}</i>
                    <div>
                      <b><B en={c.en} ta={c.ta} /></b>
                      {c.detail.map((d, i) => <div className="note" key={i}>{d}</div>)}
                      {!c.ok && appAction(c.k)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="fin-col">
              <div className="fin-h"><b>2 · <B en="Office check" ta="ஆபிஸ் செக்" /></b><span className={`cnt ${offOk ? 'ok' : 'warn'}`}>{pg.officeDone}/{OFFICE_CHECKS.length}</span></div>
              <div className="note"><B en="Tick each one after checking the bills and the paper sheet" ta="பில்லோட செக் பண்ணிட்டு டிக் போடவும்" /></div>
              <ul className="fin-list office">
                {OFFICE_CHECKS.map((c) => (
                  <li key={c.k} id={`fin-o-${c.k}`} className={s.checks?.[c.k] ? 'is-ok' : ''}>
                    <label><input type="checkbox" disabled={!can.edit} checked={!!s.checks?.[c.k]} onChange={(e) => tick(c.k, e.target.checked)} /><span><b>{c.en}</b> <span className="ta">{c.ta}</span></span></label>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="fin-foot">
            <span className="note">{pg.complete ? <B en="Both checks complete · ready to close" ta="இரண்டு செக்கும் முடிந்தது." />
              : <B en={`Complete both checks to close · App ${pg.appDone}/${pg.app.length} · Office ${pg.officeDone}/${OFFICE_CHECKS.length}`} ta="இரண்டு செக்கும் முடிந்தால் தான் க்ளோஸ் செய்ய முடியும்" />}</span>
            {can.edit && <button type="button" id="fin-close" className={`btn big${pg.complete ? '' : ' soft'}`} onClick={closeSheet}><B en="Close sheet" ta="ஷீட் க்ளோஸ்" /></button>}
          </div>
        </>
      )}
    </section>
  )

  // ---------- five boxes under the title ----------
  const names = [s.driver, s.driver2].filter(Boolean)
  const dTitle: [string, string] = s.settled || closed ? ['Driver', 'டிரைவர்'] : r.settle > 0 ? ['Pay driver', 'டிரைவருக்கு கொடு'] : r.settle < 0 ? ['Driver returns', 'டிரைவர் திருப்பி தரணும்'] : ['Driver', 'டிரைவர்']
  const tiles = (
    <section className="tiles t5" ref={tilesRef}>
      <div className="tile c-green"><div>
        <span className="tt"><B en="Rent" ta="வாடகை" /></span><b className="num">{inr(r.rent)}</b>
        <span className="note">{r.pending ? <span className="warn"><B en={'Due ' + inr(r.pending)} ta="பெண்டிங்" /></span> : r.rent ? <span className="ok"><B en="All received" ta="முழுசா வந்தாச்சு" /></span> : '—'}</span>
      </div></div>
      <div className="tile c-red"><div>
        <span className="tt"><B en="Expense" ta="செலவு" /></span><b className="num">{inr(r.expense)}</b>
        <span className="note">{r.rent ? Math.round((r.expense / r.rent) * 100) : 0}% <B en="of rent" ta="வாடகையில்" /></span>
      </div></div>
      <div className="tile c-blue"><div>
        <span className="tt"><B en="Balance" ta="பேலன்ஸ்" /></span><b className={`num ${r.balance < 0 ? 'bad' : ''}`}>{inr(r.balance)}</b>
        <span className="note">{r.days || '—'} <B en="days" ta="நாள்" /> · {r.km ? nf(r.km) + ' km' : '— km'} · {r.mileage ? r.mileage.toFixed(2) : '—'} km/L</span>
      </div></div>
      <div className="tile c-purple"><div>
        <span className="tt"><B en={dTitle[0]} ta={dTitle[1]} /></span>
        {s.settled || closed ? <b><B en="Settled ✓" ta="செட்டில்" /></b> : <b className="num">{inr(Math.abs(r.settle))}</b>}
        <span className="note names">{names.length ? <DriverLines s={s} /> : <B en="No driver" ta="டிரைவர் இல்லை" />}</span>
      </div></div>
      <div className={`tile sheet-t ${closed ? 'c-dgreen' : 'c-orange'}`}><div>
        <span className="tt"><B en="Sheet" ta="ஷீட்" /></span>
        {closed ? <b><B en="Closed ✓" ta="க்ளோஸ் ஆச்சு" /></b> : <b><B en="Open" ta="ஓப்பன்" /></b>}
        <span className="note">{closed ? fmtDate(s.closedAt || '') : <B en={`Checks done ${done}/${all}`} ta="செக் முடிந்தது" />}</span>
      </div></div>
    </section>
  )

  // frozen bar: number, plate, status and the four numbers; tap to go back up
  const fourth = s.settled || closed ? <b className="ok">✓</b> : <b className="c-orange">{inr(Math.abs(r.settle))}</b>
  const frz = (
    <div className={`frz${frozen ? ' on' : ''}`} aria-hidden={!frozen} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} title="Back to top / மேலே">
      <span className="frz-id"><b className="frz-no">{s.no || '—'}</b>{s.vehicle && <Plate reg={s.vehicle} />}<span className="frz-st"><StatusPill s={s} r={r} short /></span></span>
      <span className="frz-n">
        <span><i><B en="Rent" ta="வாடகை" /></i><b className="c-green">{inr(r.rent)}</b></span>
        <span><i><B en="Expense" ta="செலவு" /></i><b className="c-red">{inr(r.expense)}</b></span>
        <span><i><B en="Balance" ta="பேலன்ஸ்" /></i><b className={r.balance < 0 ? 'bad' : 'c-blue'}>{inr(r.balance)}</b></span>
        <span><i>{closed ? <B en="Closed" ta="க்ளோஸ் ஆச்சு" /> : s.settled ? <B en="Driver settled" ta="செட்டில்" /> : <B en={r.settle < 0 ? 'Returns' : 'Pay driver'} ta={r.settle < 0 ? 'திருப்பி' : 'கொடு'} />}</i>{fourth}</span>
      </span>
    </div>
  )

  // ---------- this month's sheets (27-inch screens only; not built on smaller screens) ----------
  let side: React.ReactNode = null
  if (wide) {
    const mon = monthOf(s)
    const monthSheets = book.sheets.filter((x) => monthOf(x) === mon && (x.id === s.id || !isEmptySheet(x))).sort(byNumber)
    side = (
      <nav className="panel side s-blue" aria-label="This month's trip sheets">
        <SecHead icon="list" en="This month" ta="இந்த மாதம்" meta={monthSheets.length} />
        <div className="side-l">
          {monthSheets.map((x) => (
            <button type="button" key={x.id} className={x.id === s.id ? 'on' : ''} aria-current={x.id === s.id ? 'true' : undefined} onClick={() => router.push(`/dashboard/sheets/${x.id}`)}>
              <span className="side-t"><span className="reg">{x.vehicle || '—'}</span><span className="num">{inr(calc(x).balance)}</span></span>
              <span className="note">{x.no || '—'} · {fmtD(x.from)} – {fmtD(x.to)}{x.closed ? ' · ✓' : ''}</span>
            </button>
          ))}
        </div>
      </nav>
    )
  }

  const chk = (ok: boolean, en: string, ta: string, n: string) => (
    <span className={ok ? 'ok' : 'warn'}><b>{ok ? '✓' : '!'} {en} {n}</b> <span className="ta">{ta}</span></span>
  )
  const route = routeFull(s)
  const dates = s.from || s.to ? `${fmtDate(s.from) || '—'} – ${fmtDate(s.to) || '—'}` : ''
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      {frz}
      <header className="top sheet-top">
        <div className="crumbs">
          <button type="button" className="link" onClick={() => router.push('/dashboard/sheets')}>← <B en="All trip sheets" ta="எல்லா ஷீட்" /></button>
          <SheetSwitcher currentId={s.id} />
        </div>
        <div className="actions sheet-acts">
          {can.edit && <button type="button" className="ghost" onClick={nextSheet}><B en="Next sheet for this truck" ta="அடுத்த ஷீட்" /></button>}
          <button type="button" className="ghost" disabled={pdfBusy} onClick={pdf}>{pdfBusy ? <B en="Making PDF…" ta="PDF தயாராகிறது…" /> : <B en="Download PDF" ta="PDF டவுன்லோட்" />}</button>
          <button type="button" className="ghost" onClick={copy}><B en="WhatsApp" ta="WhatsApp-க்கு காப்பி" /></button>
          <button type="button" className="ghost" onClick={copyMemo}><B en="Driver memo" ta="டிரைவர் மெமோ" /></button>
          <button type="button" className="ghost" disabled={memoBusy} onClick={memoPdf}>{memoBusy ? <B en="Making PDF…" ta="PDF தயாராகிறது…" /> : <B en="Driver memo · PDF" ta="டிரைவர் மெமோ PDF" />}</button>
          {!can.owner || closed ? null : confirmDel ? (
            <span className="actions">
              <span className="note"><B en="Delete this sheet?" ta="இந்த ஷீட்டை நீக்கவா?" /></span>
              <button type="button" className="ghost danger" onClick={deleteSheet}><B en="Delete" ta="டெலீட்" /></button>
              <button type="button" className="ghost" onClick={() => setConfirmDel(false)}><B en="Keep" ta="வேண்டாம்" /></button>
            </span>
          ) : (
            <button type="button" className="ghost danger" onClick={() => setConfirmDel(true)}><B en="Delete" ta="டெலீட்" /></button>
          )}
        </div>
      </header>
      <div className="sheet-title">
        <h1 className="sheet-h">{s.no && <span>{s.no}</span>}{s.vehicle ? <Plate reg={s.vehicle} /> : <B en="New trip sheet" ta="புதிய ஷீட்" />}{s.vehicle && <StatusPill s={s} r={r} />}</h1>
        <div className="st-row">
          {closed ? <span className="note"><B en="Locked" ta="பூட்டப்பட்டது" /></span> : <>
            {chk(appOk, 'App check', 'ஆப் செக்', `${pg.appDone}/${pg.app.length}`)}
            {chk(offOk, 'Office check', 'ஆபிஸ் செக்', `${pg.officeDone}/${OFFICE_CHECKS.length}`)}
          </>}
          <span className="note">{[dates, route, s.paperNo ? `memo ${s.paperNo}` : ''].filter(Boolean).join(' · ')}</span>
        </div>
        {!can.edit && <div className="note"><B en="View only — you can see and download, not change." ta="பார்க்க மட்டும் — மாற்ற முடியாது." /></div>}
      </div>
      {closed && (
        <div className="panel closed-b">
          <i className="lock" aria-hidden="true"><Icon name="lock" /></i>
          <div>
            <b><B en={`Sheet closed · ${fmtDate(s.closedAt || '')}`} ta="ஷீட் க்ளோஸ் ஆச்சு" /></b>
            <div className="note"><B en="Driver settled and all rent received — the trip accounts tally. The sheet is locked." ta="டிரைவர் செட்டில், எல்லா வாடகையும் வந்தாச்சு. ஷீட் பூட்டப்பட்டது." /></div>
          </div>
          {reopenBtn}
        </div>
      )}
      {tiles}
      <nav className="sec-tabs" aria-label="Sections">
        <button type="button" onClick={() => go('sec-loads')}><B en="Loads" ta="லோடு" /></button>
        <button type="button" onClick={() => go('sec-diesel')}><B en="Diesel" ta="டீசல்" /></button>
        <button type="button" onClick={() => go('sec-exp')}><B en="Expenses" ta="செலவு" /></button>
        <button type="button" onClick={() => go('sum-drv')}><B en="Driver" ta="டிரைவர்" /></button>
        <button type="button" onClick={() => go('finish')}><B en="Finish" ta="முடி" /></button>
      </nav>
      <div
        className={`editor${locked ? ' locked' : ''}`}
        ref={root}
        onKeyDown={onKeyDown}
        onPointerDown={locked ? undefined : onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => onPointerEnd(e)}
        onPointerCancel={(e) => onPointerEnd(e, true)}
      >
        {side}
        <fieldset className="col" disabled={locked}>
          {check}
          {carry}
          <div className="panel s-blue"><SecHead icon="clipboard" en="Sheet details" ta="ஷீட் விவரம்" />{hdr}</div>
          {loads}
          {payments}
          {diesel}
          <div className="cats" id="sec-exp">{shownCats.map(catPanel)}{!locked && more}</div>
          {bata}
          {advances}
        </fieldset>
        <aside className="sum" id="sum"><SumPanel s={s} r={r} canSettle={can.edit} onSettle={() => setSettling(true)} onFinish={toFinish} /></aside>
      </div>
      {finish}

      <div className="totbar" ref={bar}>
        <span className="tb-bal"><span className="lbl"><B en="Balance" ta="பேலன்ஸ்" /></span><b className={`num ${r.balance < 0 ? 'bad' : ''}`}>{inr(r.balance)}</b></span>
        <span className="tb-acts">
          {!locked && <button type="button" className="ghost" onClick={() => openQuick()}>+ <B en="Add" ta="சேர்" /></button>}
          {locked ? <StatusPill s={s} r={r} short /> : s.settled
            ? <button type="button" className="btn" onClick={toFinish}><B en="Finish ↓" ta="முடி ↓" /></button>
            : <button type="button" className="btn" onClick={() => setSettling(true)}><B en="Settle" ta="செட்டில்" /></button>}
        </span>
      </div>

      {settling && <SettlePane s={s} onClose={() => setSettling(false)} onCopy={copy} />}
      {missing && (
        <Modal label="Checklist not done" onClose={() => setMissing(null)}>
          <i className="m-ic" aria-hidden="true">!</i>
          <h3><B en="Checklist not done" ta="செக் லிஸ்ட் முடியவில்லை" /></h3>
          <p className="note"><B en="The sheet can close only after these are done:" ta="இவை முடிந்த பின் தான் ஷீட் க்ளோஸ் ஆகும்:" /></p>
          <ul>{missing.map((m) => { const [en, ta] = m.split(' / '); return <li key={m}><b>{en}</b> <span className="ta">{ta}</span></li> })}</ul>
          <button type="button" className="btn" autoFocus onClick={() => { setMissing(null); requestAnimationFrame(firstUndone) }}>OK <span className="ta">சரி</span></button>
        </Modal>
      )}
      {reopen && (
        <Modal label="Reopen sheet" onClose={() => setReopen(false)}>
          <h3><B en="Reopen this sheet?" ta="ஷீட்டை ரீஓப்பன் செய்யவா?" /></h3>
          <p className="note"><B en="Every box can be changed again. The Office check ticks are kept. Its profit line leaves Accounts until the sheet is closed again." ta="மீண்டும் மாற்றலாம். டிக் அப்படியே இருக்கும்." /></p>
          <div className="m-acts">
            <button type="button" className="ghost" onClick={() => setReopen(false)}><B en="Keep closed" ta="க்ளோஸ் ஆகவே வை" /></button>
            <button type="button" className="btn" autoFocus onClick={doReopen}><B en="Reopen sheet" ta="ஷீட் ரீஓப்பன்" /></button>
          </div>
        </Modal>
      )}
      {quick && (
        <QuickAdd
          kind={quick.kind}
          onClose={() => setQuick(null)}
          onAdded={(v) => set(quick.path, v)}
        />
      )}
      {copyText !== null && (
        <Drawer onClose={() => setCopyText(null)}>
          <div className="pane">
            <h3><B en="Copy this summary" ta="இதை காப்பி செய்யவும்" /></h3>
            <textarea readOnly value={copyText} autoFocus onFocus={(e) => e.target.select()} />
            <div className="row"><button type="button" className="ghost" onClick={() => setCopyText(null)}><B en="Close" ta="க்ளோஸ்" /></button></div>
          </div>
        </Drawer>
      )}
    </>
  )
}

/** Rent received against rent: green when full, orange when part, red outline when nothing yet. */
function RentGot({ rent, got }: { rent: number; got: number }) {
  if (!rent && !got) return null
  const extra = got - rent
  const st = got <= 0 ? 'none' : extra >= 0 ? 'full' : 'part'
  const pctW = rent ? Math.min(100, (got / rent) * 100) : 100
  return (
    <div className={`rgot ${st}`}>
      <span className="num">{inr(got)}</span>
      <span className="rbar" aria-hidden="true"><i style={{ width: pctW + '%' }} /></span>
      <span className="rnote">
        {extra > 0 ? <B en={'+' + inr(extra) + ' extra'} ta="டிரைவருக்கு கூடுதல்" />
          : st === 'full' ? <B en="full" ta="முழுதும்" />
          : <B en={'due ' + inr(-extra)} ta="பெண்டிங்" />}
      </span>
    </div>
  )
}

function SumPanel({ s, r, canSettle, onSettle, onFinish }: { s: Sheet; r: SheetCalc; canSettle: boolean; onSettle: () => void; onFinish: () => void }) {
  const row = (en: string, ta: string, v: number, cls = '') => (
    <div className={`r ${cls}`} key={en + cls}><span><B en={en} ta={ta} /></span><span className="num">{inr(v)}</span></div>
  )
  // the 9 fixed heads in order, always shown (even at ₹0), then extra heads when used
  const exp = fixedHeads(r)
  return (
    <>
      {/* settling the driver comes before finishing the sheet; allowed while party rent is still pending */}
      <div className="panel s-purple" id="sum-drv">
        <SecHead icon="person" en="Driver account" ta="டிரைவர் கணக்கு" />
        <div className="ledger"><DriverRows r={r} s={s} /></div>
        <div className={`verdict ${r.settle < 0 ? 'ret' : ''}`}>
          <span>{r.settle > 0 ? 'Pay driver' : r.settle < 0 ? 'Driver returns' : 'Even'}<small className="ta">{r.settle > 0 ? 'டிரைவருக்கு கொடுக்கணும்' : r.settle < 0 ? 'டிரைவர் திருப்பி தரணும்' : 'சரி'}</small></span>
          <span className="num">{inr(Math.abs(r.settle))}</span>
        </div>
        {canSettle && (
          <div className="settle-here">
            {s.settled ? (
              <>
                <button type="button" className="btn done-b" onClick={onSettle}>✓ <B en="Driver settled · view" ta="டிரைவர் செட்டில் ஆனது" /></button>
                {!s.closed && <button type="button" className="link" onClick={onFinish}><B en="Next: finish the sheet below ↓" ta="அடுத்து: கீழே ஷீட்டை முடிக்க" /></button>}
              </>
            ) : (
              <>
                <button type="button" className="btn" onClick={onSettle}><B en="Settle with driver" ta="டிரைவர் கணக்கு செட்டில்" /></button>
                <span className="note"><B en="Then finish the sheet at the bottom" ta="அப்புறம் கீழே ஷீட்டை முடிக்கவும்" /></span>
              </>
            )}
          </div>
        )}
      </div>
      <div className="panel s-blue">
        <SecHead icon="calc" en="Sheet total" ta="மொத்தம்" />
        <div className="ledger">
          <div className="grp"><B en="Income" ta="வரவு" /></div>
          {row('Total rent', 'மொத்த வாடகை', r.rent, 'tot first')}
          {row('Received in account / cheque', 'அக்கவுண்ட் / செக்', r.accRecv, 'sm in')}
          <div className="r sm in"><span><B en="Collected by driver" ta="டிரைவர் வாடகை வாங்கியது" /></span><span className="num"><DriverPop s={s}><span className="c-purple">{inr(r.drvRecv)}</span></DriverPop></span></div>
          <CollectLines s={s} />
          <div className="r sm in"><span><B en="Still to come" ta="வாடகை பெண்டிங்" /></span><span className={`num ${r.pending ? 'warn' : 'ok'}`}>{inr(r.pending)}</span></div>
          <div className="grp"><B en="Expenses" ta="செலவு" /></div>
          {exp.map((x) => row(x[0], x[1], x[2], 'sm'))}
          {row('Total expense', 'மொத்த செலவு', r.expense, 'tot')}
          <div className="grp"><B en="Result" ta="பேலன்ஸ் கணக்கு" /></div>
          <div className="r sm"><span><B en="Rent − expense" ta="வாடகை − செலவு" /></span><span className="num">{inr(r.rent)} − {inr(r.expense)}</span></div>
          <div className="r big"><span><B en="Balance" ta="பேலன்ஸ்" /></span><span className={`num ${r.balance < 0 ? 'bad' : 'c-blue'}`}>{inr(r.balance)}</span></div>
          <div className="r sm"><span><B en="Per day" ta="ஒரு நாளுக்கு பேலன்ஸ்" /> · {r.days || '—'} <B en="days" ta="நாள்" /></span><span className="num">{r.days ? inr(r.perDay) : '—'}</span></div>
          <div className="r sm"><span><B en="Per km" ta="ஒரு கி.மீ-க்கு பேலன்ஸ்" /> · {r.km ? nf(r.km) + ' km' : '—'}</span><span className="num">{r.perKm ? '₹' + r.perKm.toFixed(2) : '—'}</span></div>
          <div className="r sm"><span><B en="Mileage" ta="மைலேஜ்" /> · {nf(r.litres)} L</span><span className="num">{r.mileage ? r.mileage.toFixed(2) + ' km/L' : '—'}</span></div>
        </div>
      </div>
      <ChangeHistory sheetId={s.id} />
    </>
  )
}
