'use client'

import { useState } from 'react'
import { fmtDate, nf, num, today, uid } from '@/lib/convoy/format'
import { daysTo, odometer, PAPER_KINDS, paperOf, paperState, servicesDue, tyreKm } from '@/lib/convoy/fleet'
import { settingsOf } from '@/lib/convoy/settings'
import type { PaperKind, Service } from '@/lib/convoy/types'
import { useBook } from '@/components/convoy/BookProvider'
import { DateInput } from '@/components/convoy/inputs'
import { B, ConfirmButton, Head, Modal, Photos, Plate } from '@/components/convoy/ui'

/** Fleet care: truck papers (with photos), service due, tyres. No GPS / live tracking. */
export default function FleetPage() {
  const { book, mutate, toast, can } = useBook()
  const st = settingsOf(book)
  const soon = st.remind.papers
  const regs = book.vehicles.map((v) => v.reg)
  const [paper, setPaper] = useState<{ reg: string; kind: PaperKind } | null>(null)
  const [svc, setSvc] = useState<Service | null>(null)

  const states = regs.flatMap((reg) => PAPER_KINDS.map(([k]) => paperState(paperOf(book.papers, reg, k)?.until, soon)))
  const n = { expired: states.filter((x) => x === 'expired').length, soon: states.filter((x) => x === 'soon').length, ok: states.filter((x) => x === 'ok').length, none: states.filter((x) => x === 'none').length }
  const due = servicesDue(book.services.filter((x) => x.kind === 'service'), book.sheets)
  const tyres = book.services.filter((x) => x.kind === 'tyre').sort((a, b) => a.vehicle.localeCompare(b.vehicle) || b.date.localeCompare(a.date))

  const cell = (reg: string, kind: PaperKind) => {
    const p = paperOf(book.papers, reg, kind)
    const s = paperState(p?.until, soon)
    const d = p?.until ? daysTo(p.until) : 0
    return (
      <td key={kind}>
        <button type="button" className={`pp pp-${s}`} onClick={() => setPaper({ reg, kind })} disabled={!can.edit && !p}>
          {s === 'none' ? <B en="Add date" ta="தேதி போடு" /> : <>
            <b>{fmtDate(p!.until)}</b>
            <span className="note">{s === 'expired' ? <B en={`expired ${-d} days`} ta="முடிந்தது" /> : s === 'soon' ? <B en={`${d} days left`} ta="நாள் உள்ளது" /> : '✓'}{p!.photos?.length ? ' · 📷' : ''}</span>
          </>}
        </button>
      </td>
    )
  }
  const blankSvc = (kind: Service['kind']): Service => ({ id: uid(), kind, vehicle: regs[0] || '', date: today(), work: '', km: '', nextKm: '', nextDate: '', note: '' })

  return (
    <>
      <Head title={<B en="Fleet care" ta="வண்டி மெயின்டனன்ஸ்" />} sub={<B en={`${regs.length} trucks · papers, service and tyres`} ta="பேப்பர், சர்வீஸ், டயர்" />}>
        {can.edit && <>
          <button type="button" className="ghost" onClick={() => setSvc(blankSvc('tyre'))}>+ <B en="Tyre" ta="டயர்" /></button>
          <button type="button" className="btn" onClick={() => setSvc(blankSvc('service'))}>+ <B en="Service" ta="சர்வீஸ்" /></button>
        </>}
      </Head>
      <section className="kpis k3">
        <div className={`kpi ${n.expired ? 'k-bad' : ''}`}><span className="kt"><B en="Expired" ta="முடிந்தது" /></span><span className={`val ${n.expired ? 'bad' : ''}`}>{n.expired}</span><span className="note"><B en="renew now" ta="உடனே புதுப்பிக்கவும்" /></span></div>
        <div className={`kpi ${n.soon ? 'k-warn' : ''}`}><span className="kt"><B en={`Due in ${soon} days`} ta={`${soon} நாளில்`} /></span><span className={`val ${n.soon ? 'c-orange' : ''}`}>{n.soon}</span><span className="note"><B en="plan the renewal" ta="ஏற்பாடு செய்யவும்" /></span></div>
        <div className="kpi"><span className="kt"><B en="All good" ta="சரி" /></span><span className="val ok">{n.ok}</span><span className="note">{n.none ? <B en={`${n.none} dates not entered`} ta="தேதி போடவில்லை" /> : '✓'}</span></div>
      </section>

      <section className="panel">
        <h2><B en="Truck papers" ta="வண்டி பேப்பர்" /></h2>
        {!regs.length ? <div className="empty"><B en="Add trucks in Drivers & vehicles first." ta="முதலில் வண்டி சேர்க்கவும்." /></div> : (
          <div className="tblwrap">
            <table className="papers-t">
              <thead><tr><th>Truck<span className="ta">வண்டி</span></th>{PAPER_KINDS.map(([k, en, ta]) => <th key={k}>{en}<span className="ta">{ta}</span></th>)}</tr></thead>
              <tbody>{regs.map((reg) => <tr key={reg}><td><Plate reg={reg} /></td>{PAPER_KINDS.map(([k]) => cell(reg, k))}</tr>)}</tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid2">
        <div className="panel">
          <h2><B en="Service due" ta="சர்வீஸ்" /></h2>
          {!due.length ? <div className="empty"><B en="No services entered. Press + Service after each service, with the next service km." ta="சர்வீஸ் இல்லை." /></div> : (
            <ul className="svc-l">
              {due.map((d) => (
                <li key={d.svc.id} className={d.state} onClick={() => setSvc({ ...d.svc })}>
                  <span><Plate reg={d.svc.vehicle} /> <b>{d.svc.work || 'Service'}</b><span className="note"> · <B en={`last ${fmtDate(d.svc.date)}${num(d.svc.km) ? ' at ' + nf(num(d.svc.km)) + ' km' : ''}`} ta="கடைசி" /></span></span>
                  <span className={d.state === 'over' ? 'bad' : d.state === 'soon' ? 'warn' : 'ok'}>
                    {d.kmLeft != null && (d.kmLeft < 0 ? <B en={`overdue ${nf(-d.kmLeft)} km`} ta="கி.மீ தாண்டியது" /> : <B en={`in ${nf(d.kmLeft)} km`} ta="கி.மீ-ல்" />)}
                    {d.kmLeft != null && d.daysLeft != null && ' · '}
                    {d.daysLeft != null && (d.daysLeft < 0 ? <B en={`${-d.daysLeft} days late`} ta="நாள் தாமதம்" /> : <B en={`in ${d.daysLeft} days`} ta="நாளில்" />)}
                    {d.kmLeft == null && d.daysLeft == null && '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="note" style={{ padding: '0 18px 14px' }}><B en="Km now is the highest km on the truck's trip sheets." ta="டிரிப் ஷீட்டில் உள்ள கி.மீ வைத்து." /></div>
        </div>
        <div className="panel">
          <h2><B en="Tyres" ta="டயர்" /></h2>
          {!tyres.length ? <div className="empty"><B en="No tyres entered." ta="டயர் இல்லை." /></div> : (
            <div className="tblwrap">
              <table>
                <thead><tr><th>Truck<span className="ta">வண்டி</span></th><th>Position<span className="ta">இடம்</span></th><th>Fitted<span className="ta">போட்டது</span></th><th className="num">Run<span className="ta">ஓடியது</span></th></tr></thead>
                <tbody>{tyres.map((t) => {
                  const run = tyreKm(t, book.sheets)
                  return (
                    <tr key={t.id} className="click" onClick={() => setSvc({ ...t })}>
                      <td><Plate reg={t.vehicle} /></td><td>{t.work || '—'}{t.note && <span className="note"> · {t.note}</span>}</td>
                      <td>{fmtDate(t.date)}{num(t.km) ? <span className="note"> · {nf(num(t.km))} km</span> : null}</td>
                      <td className="num">{run != null ? nf(run) + ' km' : '—'}</td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {paper && <PaperForm reg={paper.reg} kind={paper.kind} readOnly={!can.edit} onClose={() => setPaper(null)} onSave={(until, photos) => {
        mutate((b) => {
          const p = b.papers.find((x) => x.vehicle === paper.reg && x.kind === paper.kind)
          if (p) { p.until = until; p.photos = photos } else b.papers.push({ id: uid(), vehicle: paper.reg, kind: paper.kind, until, photos })
        })
        toast('Saved / சேவ் ஆனது'); setPaper(null)
      }} />}
      {svc && <SvcForm init={svc} regs={regs} odo={odometer(svc.vehicle, book.sheets)} readOnly={!can.edit} isNew={!book.services.some((x) => x.id === svc.id)}
        onClose={() => setSvc(null)}
        onDelete={() => { mutate((b) => { b.services = b.services.filter((x) => x.id !== svc.id) }); setSvc(null) }}
        onSave={(v) => {
          mutate((b) => { const i = b.services.findIndex((x) => x.id === v.id); if (i >= 0) b.services[i] = v; else b.services.push(v) })
          toast('Saved / சேவ் ஆனது'); setSvc(null)
        }} />}
    </>
  )
}

function PaperForm({ reg, kind, readOnly, onClose, onSave }: { reg: string; kind: PaperKind; readOnly: boolean; onClose: () => void; onSave: (until: string, photos: string[]) => void }) {
  const { book } = useBook()
  const p = paperOf(book.papers, reg, kind)
  const [until, setUntil] = useState(p?.until || '')
  const [photos, setPhotos] = useState<string[]>(p?.photos || [])
  const k = PAPER_KINDS.find((x) => x[0] === kind)!
  return (
    <Modal label={k[1]} onClose={onClose}>
      <h3><B en={`${k[1]} · ${reg}`} ta={k[2]} /></h3>
      <div className="f"><label htmlFor="pa-u"><B en="Valid until" ta="கடைசி தேதி" /></label>{readOnly ? <b>{fmtDate(until)}</b> : <DateInput id="pa-u" value={until} onChange={setUntil} label="Valid until" />}</div>
      <div className="f"><span className="note"><B en="Photo of the paper" ta="பேப்பர் போட்டோ" /></span><Photos ids={photos} onChange={setPhotos} readOnly={readOnly} label={k[1]} /></div>
      <div className="m-acts">
        <button type="button" className="ghost" onClick={onClose}><B en={readOnly ? 'Close' : 'Cancel'} ta="க்ளோஸ்" /></button>
        {!readOnly && <button type="button" className="btn" disabled={!until} onClick={() => onSave(until, photos)}><B en="Save" ta="சேவ்" /></button>}
      </div>
    </Modal>
  )
}

function SvcForm({ init, regs, odo, readOnly, isNew, onClose, onSave, onDelete }: { init: Service; regs: string[]; odo: number; readOnly: boolean; isNew: boolean; onClose: () => void; onSave: (v: Service) => void; onDelete: () => void }) {
  const [v, setV] = useState<Service>(init)
  const tyre = v.kind === 'tyre'
  const fld = (k: 'work' | 'km' | 'nextKm' | 'note', en: string, ta: string, numeric?: boolean) => (
    <div className="f"><label htmlFor={'sv-' + k}>{en} <span className="ta">{ta}</span></label>
      <input id={'sv-' + k} readOnly={readOnly} className={numeric ? 'n' : ''} inputMode={numeric ? 'numeric' : undefined} value={String(v[k] ?? '')} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>
  )
  return (
    <Modal label={tyre ? 'Tyre' : 'Service'} onClose={onClose}>
      <h3>{tyre ? <B en="Tyre fitted" ta="டயர் போட்டது" /> : <B en="Service done" ta="சர்வீஸ் செய்தது" />}</h3>
      <div className="f"><label htmlFor="sv-v"><B en="Truck" ta="வண்டி" /></label>
        <select id="sv-v" disabled={readOnly} value={v.vehicle} onChange={(e) => setV({ ...v, vehicle: e.target.value })}>{regs.map((r) => <option key={r}>{r}</option>)}</select></div>
      <div className="f"><label htmlFor="sv-d"><B en="Date" ta="தேதி" /></label><DateInput id="sv-d" value={v.date} onChange={(d) => setV({ ...v, date: d })} label="Date" /></div>
      {fld('work', tyre ? 'Position (front pair, rear 4…)' : 'Work done', tyre ? 'இடம்' : 'செய்த வேலை')}
      {fld('km', `Km at the time${odo ? ` (now ${nf(odo)})` : ''}`, 'அப்போது கி.மீ', true)}
      {!tyre && fld('nextKm', 'Next service at km', 'அடுத்த சர்வீஸ் கி.மீ', true)}
      {!tyre && <div className="f"><label htmlFor="sv-nd"><B en="or next service date" ta="அடுத்த தேதி" /></label><DateInput id="sv-nd" value={v.nextDate} onChange={(d) => setV({ ...v, nextDate: d })} label="Next date" /></div>}
      {fld('note', tyre ? 'Brand / note' : 'Note', 'குறிப்பு')}
      <div className="m-acts">
        {!readOnly && !isNew && <ConfirmButton onConfirm={onDelete}><B en="Delete" ta="டெலீட்" /></ConfirmButton>}
        <button type="button" className="ghost" onClick={onClose}><B en={readOnly ? 'Close' : 'Cancel'} ta="க்ளோஸ்" /></button>
        {!readOnly && <button type="button" className="btn" disabled={!v.vehicle} onClick={() => onSave(v)}><B en="Save" ta="சேவ்" /></button>}
      </div>
    </Modal>
  )
}
