// A4 PDFs, built as HTML, rendered with html2canvas and placed one image per page with jsPDF.
// Trip sheet: page 1 summary, page 2 line-by-line details. Driver memo: one page.
// Plain look that prints well in black & white: thin grey lines, 6 px corners, no gradients or stripes.
import { CATS } from './constants'
import { calc, drivers, drvCollections, fixedHeads, isComm, loadRoute, routeFull, type SheetCalc } from './calc'
import { fmtDate, inr, nf, num, today } from './format'
import type { CatKey, Sheet } from './types'

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const e = esc

// monday.com colours
const C = { ink: '#323338', mute: '#676879', line: '#E1E5EE', head: '#F5F6F8', blue: '#0073EA', ok: '#00A35C', dok: '#037F4C', warn: '#B36200', warnBg: '#FDAB3D', bad: '#E2445C', purple: '#9D50DD', soft: '#F5F6F8' }
const TA = `font-family:var(--font-tamil),'Noto Sans Tamil',sans-serif;font-weight:400`
const tb = `border-collapse:collapse;width:100%;font-size:10.8px`
const th = `text-align:left;padding:5px 6px;background:${C.head};border-bottom:1px solid ${C.line};font-weight:700;font-size:10.5px;vertical-align:bottom`
const td = `white-space:normal;padding:4px 6px;border-bottom:1px solid ${C.line};vertical-align:top`
const nr = `text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap`
const L = (en: string, ta: string) => `${en}<div style="${TA};font-size:9.5px;color:${C.mute}">${ta}</div>`
const ta = (t: string, sz = 10) => `<span style="${TA};font-size:${sz}px;color:${C.mute}">${t}</span>`
const page = (inner: string) => `<div class="pdfdoc" style="width:794px;box-sizing:border-box;padding:26px 30px 20px;background:#fff;color:${C.ink};font-family:var(--font-body),'Segoe UI',sans-serif;font-size:12px;line-height:1.38;font-variant-numeric:tabular-nums">${inner}</div>`
const sec = (en: string, t: string, col = C.ink) => `<div style="margin:12px 0 5px;display:flex;align-items:baseline;gap:8px"><b style="font-size:13.5px;color:${col}">${en}</b>${ta(t, 11)}</div>`
const card = (inner: string, st = '') => `<div style="border:1px solid ${C.line};border-radius:8px;padding:12px 14px;${st}">${inner}</div>`
const row = (en: string, t: string, v: string, st = '') => `<tr><td style="padding:3.5px 0;${st}">${en} ${ta(t)}</td><td style="padding:3.5px 0;${nr};${st}">${v}</td></tr>`
const bold = `font-weight:800;border-top:1px solid ${C.line};padding-top:6px`
const tag = (comm: boolean) => `<span style="display:inline-block;font-size:8.5px;font-weight:800;letter-spacing:.06em;padding:1px 6px;border-radius:4px;border:1px solid ${comm ? C.warn : C.ok};color:${comm ? C.warn : C.ok}">${comm ? 'COMM' : 'RENT'}</span>`
const settleWords = (v: number): [string, string] =>
  v > 0 ? ['Pay to driver', 'டிரைவருக்கு கொடுக்கணும்'] : v < 0 ? ['Driver returns', 'டிரைவர் திருப்பி தரணும்'] : ['Even', 'சரி']

/** Logo and name on the left with the PDF title; plate, sheet no., memo no. and status on the right. */
function header(s: Sheet, titleEn: string, titleTa: string) {
  const badge = s.closed
    ? [`✓ Closed${s.closedAt ? ' ' + fmtDate(s.closedAt) : ''}`, C.dok]
    : s.settled ? ['✓ Driver settled', C.ok] : ['Open · not settled', C.warnBg]
  return `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding-bottom:10px">
    <div style="display:flex;align-items:center;gap:12px">
      <img src="/logo.jpg" alt="" width="52" height="66" style="border-radius:6px;display:block;object-fit:cover">
      <div>
        <div style="font-size:21px;font-weight:800;letter-spacing:-.01em">PalaniMurugan</div>
        <div style="font-size:9.5px;color:${C.mute};letter-spacing:.18em;font-weight:700;margin-top:2px">FLEET ACCOUNTS</div>
        <div style="font-size:11.5px;font-weight:700;margin-top:6px">${titleEn} ${ta(titleTa, 10.5)}</div>
      </div>
    </div>
    <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:2px">
      ${s.vehicle ? `<div style="font-family:Consolas,'Courier New',monospace;font-weight:700;font-size:21px;letter-spacing:.06em;background:#FFD400;color:#111;border:2px solid #111;border-radius:6px;padding:3px 12px;line-height:1.2;white-space:nowrap">${e(s.vehicle)}</div>` : ''}
      <div style="font-size:9.5px;color:${C.mute};font-weight:700;letter-spacing:.04em;margin-top:4px">SHEET NO. ${ta('ஷீட் நம்பர்', 9)}</div>
      <div style="font-size:22px;font-weight:800;color:${C.blue};line-height:1.1">${e(s.no || '—')}</div>
      ${s.paperNo ? `<div style="font-size:10.5px;color:${C.mute}">Memo no. ${ta('மெமோ நம்பர்', 9.5)} <b style="color:${C.ink}">${e(s.paperNo)}</b></div>` : ''}
      <div style="margin-top:3px;font-size:10.5px;font-weight:700;color:#fff;background:${badge[1]};border-radius:4px;padding:2px 8px">${badge[0]}</div>
    </div></div>
    <div style="border-top:3px solid ${C.blue}"></div>`
}

/** One row of boxes under the header: START · END · START KM · END KM (or the memo's three). */
function strip(items: [string, string, string][]) {
  return `<div style="display:grid;grid-template-columns:repeat(${items.length},minmax(0,1fr));border:1px solid ${C.line};border-top:0;border-radius:0 0 6px 6px;background:${C.soft}">
    ${items.map(([en, t, v], i) => `<div style="padding:8px 12px;${i ? `border-left:1px solid ${C.line}` : ''};min-width:0"><div style="font-size:9.5px;color:${C.mute};font-weight:700;letter-spacing:.05em">${en} ${ta(t, 9)}</div><div style="font-size:14px;font-weight:700;margin-top:2px">${v || '—'}</div></div>`).join('')}</div>`
}

/** Advance to driver: GPay / cash lines, subtotal, then rent the driver collected (from which load), subtotal, total. */
function advanceTable(s: Sheet, r: SheetCalc) {
  const advs = (s.advances || []).map((a, i) => `<tr><td style="${td}">${i + 1}</td><td style="${td}">${fmtDate(a.date)}</td><td style="${td}">${e(a.mode)}</td><td style="${td}" colspan="2">${e(a.note || '')}</td><td style="${td};${nr}">${inr(num(a.amount))}</td></tr>`).join('')
  const dc = drvCollections(s)
  if (!advs && !dc.length) return ''
  const sub = (label: string, t: string, v: number) => `<tr><td style="${td}"></td><td colspan="4" style="${td};font-weight:800">${label} <span style="${TA};font-weight:400;color:${C.mute}">/ ${t}</span></td><td style="${td};${nr};font-weight:800">${inr(v)}</td></tr>`
  const coll = dc.map((c, i) => `<tr><td style="${td};color:${C.mute}">${String.fromCharCode(97 + (i % 26))}</td><td style="${td}">${fmtDate(c.date)}</td><td style="${td}" colspan="2">Load ${c.load} · ${e(c.route)}</td><td style="${td}">${tag(c.comm)}</td><td style="${td};${nr}">${inr(c.amount)}</td></tr>`).join('')
  return `${sec('Advance to driver', 'அட்வான்ஸ்')}<table style="${tb}"><tr><th style="${th}">#</th><th style="${th}">${L('Date', 'தேதி')}</th><th style="${th}">${L('Mode', 'முறை')}</th><th style="${th}" colspan="2">${L('Note', 'குறிப்பு')}</th><th style="${th};${nr}">${L('Amount', 'அமௌண்ட்')}</th></tr>
    ${advs}${sub('Cash / GPay subtotal', 'கேஷ் / ஜிபே', r.advManual)}
    ${dc.length ? `<tr><td colspan="6" style="${td};font-weight:700">Driver rent collection <span style="${TA};font-weight:400;color:${C.mute}">/ டிரைவர் வாடகை வாங்கியது · from which load</span></td></tr>${coll}${sub('Driver rent collection subtotal', 'வாடகை வாங்கியது', r.drvRecv)}` : ''}
    <tr><td colspan="5" style="${td};font-weight:800;border-top:1px solid ${C.ink}">Total advance / <span style="${TA};font-weight:700">மொத்த அட்வான்ஸ்</span></td><td style="${td};${nr};font-weight:800;border-top:1px solid ${C.ink}">${inr(r.advance)}</td></tr></table>`
}

function sheetPages(s: Sheet): string[] {
  const r = calc(s)
  const by = (v: string) => (v === 'driver' ? 'Driver / டிரைவர்' : 'Office / ஆபிஸ்')
  const PM: Record<string, string> = { account: 'Account / அக்கவுண்ட்', cheque: 'Cheque / செக்', gpay: 'GPay', driver: 'Driver cash / டிரைவர் வாடகை வாங்கியது' }
  const kv = (k: string, t: string, v: string | number) => `<div style="min-width:0"><div style="font-size:9.5px;color:${C.mute};text-transform:uppercase;letter-spacing:.05em;font-weight:700">${k} <span style="${TA};text-transform:none;letter-spacing:0">${t}</span></div><div style="font-size:12.5px;font-weight:700;margin-top:1px">${v}</div></div>`
  const [settleEn, settleTa] = settleWords(r.settle)
  const top = (label: string) => `${header(s, 'Trip sheet', 'டிரிப் ஷீட்')}
    ${strip([['START', 'ஸ்டார்ட்', fmtDate(s.from)], ['END', 'எண்ட்', fmtDate(s.to)], ['START KM', 'ஸ்டார்ட் கி.மீ', num(s.startKm) ? nf(num(s.startKm)) : ''], ['END KM', 'எண்ட் கி.மீ', num(s.endKm) ? nf(num(s.endKm)) : '']])}
    <div style="margin-top:10px;font-size:10px;color:${C.mute};font-weight:700;letter-spacing:.12em">${label}</div>`

  // ---------- page 1: summary ----------
  const loadRows = s.loads.map((l, i) => {
    const got = (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
    const left = num(l.rent) - got
    const st = !num(l.rent) ? '' : left <= 0 ? `<span style="color:${C.ok};font-weight:700">Received</span>` : `<span style="color:${C.warn};font-weight:700">Due ${inr(left)}</span>`
    return `<tr><td style="${td}">${i + 1}</td><td style="${td}">${fmtDate(l.date)}</td><td style="${td}">${e(loadRoute(l))}</td><td style="${td}">${e(l.goods || '')}</td><td style="${td};${nr}">${l.ton || ''}</td><td style="${td};${nr};font-weight:700">${inr(num(l.rent))}</td><td style="${td};${nr}">${inr(Math.round((num(l.rent) * r.commPct) / 100))}</td><td style="${td};${nr}">${inr(num(l.loading))}</td><td style="${td};${nr}">${inr(num(l.unloading))}</td><td style="${td}">${st}</td></tr>`
  }).join('')
  const chip = (en: string, t: string, v: string, col?: string) => `<div style="flex:1;min-width:0;border:1px solid ${C.line};border-radius:6px;padding:8px 10px"><div style="font-size:9.5px;color:${C.mute};font-weight:700;text-transform:uppercase;letter-spacing:.04em">${en} <span style="${TA};text-transform:none;letter-spacing:0">${t}</span></div><div style="font-size:15px;font-weight:800;color:${col || C.ink}">${v}</div></div>`
  const verdict = `<div style="margin-top:10px;padding:10px 12px;border-radius:6px;border:1px solid ${C.line};background:${C.soft};display:flex;justify-content:space-between;align-items:center"><b style="font-size:13px">${settleEn}<div style="${TA};font-size:10px;color:${C.mute};font-weight:400">${settleTa}</div></b><b style="font-size:22px;color:${C.purple}">${inr(Math.abs(r.settle))}</b></div>`
  const route = routeFull(s)
  const p1 = page(`${top('TRIP SHEET SUMMARY · <span style="' + TA + ';letter-spacing:0">டிரிப் ஷீட் சுருக்கம்</span>')}
    <div style="margin-top:8px;padding:11px 14px;border:1px solid ${C.line};border-radius:8px">
      ${kv('Route', 'ரூட்', e(route || '—'))}
      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 14px;margin-top:9px">
      ${kv('Driver', 'டிரைவர்', e(drivers(s) || '—'))}${kv('Cleaner', 'கிளீனர்', e(s.cleaner || '—'))}${kv('Days', 'நாள்', r.days || '—')}${kv('Distance', 'கி.மீ', r.km ? nf(r.km) + ' km' : '—')}${kv('Diesel', 'டீசல்', nf(r.litres) + ' L')}${kv('Mileage', 'மைலேஜ்', r.mileage ? r.mileage.toFixed(2) + ' km/L' : '—')}</div></div>
    ${sec('Loads and rent', 'லோடு / வாடகை')}
    <table style="${tb}"><tr><th style="${th}">#</th><th style="${th}">${L('Date', 'தேதி')}</th><th style="${th}">${L('Route', 'லோடிங் ஊர் → அன்லோடிங் ஊர்')}</th><th style="${th}">${L('Goods', 'லோடு')}</th><th style="${th};${nr}">${L('Ton', 'டன்')}</th><th style="${th};${nr}">${L('Rent', 'வாடகை')}</th><th style="${th};${nr}">${L('Comm. ' + r.commPct + '%', 'கமிஷன்')}</th><th style="${th};${nr}">${L('Loading', 'லோடிங்')}</th><th style="${th};${nr}">${L('Unload', 'அன்லோடிங்')}</th><th style="${th}">${L('Rent status', 'வாடகை நிலை')}</th></tr>${loadRows}
    <tr><td colspan="5" style="${td};font-weight:800">Total / மொத்தம்</td><td style="${td};${nr};font-weight:800">${inr(r.rent)}</td><td style="${td};${nr};font-weight:700">${inr(r.comm)}</td><td style="${td};${nr};font-weight:700">${inr(r.loading)}</td><td style="${td};${nr};font-weight:700">${inr(r.unloading)}</td><td style="${td}"></td></tr></table>
    <div style="display:flex;gap:10px;margin-top:12px">${chip('Rent', 'வாடகை', inr(r.rent))}${chip('In account / cheque', 'அக்கவுண்ட்', inr(r.accRecv))}${chip('Driver collected', 'டிரைவர் வாடகை வாங்கியது', inr(r.drvRecv))}${chip('Still to come', 'பெண்டிங்', inr(r.pending), r.pending ? C.warn : C.ok)}</div>
    <div style="display:flex;gap:10px;margin-top:10px">${chip('Per day', 'ஒரு நாளுக்கு', r.days ? inr(r.perDay) : '—')}${chip('Per km', 'ஒரு கி.மீ-க்கு', r.perKm ? '₹' + r.perKm.toFixed(2) : '—')}${chip('Advance to driver', 'அட்வான்ஸ்', inr(r.advance))}${chip('Driver spent', 'டிரைவர் செலவு', inr(r.driverSpent))}</div>
    <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;margin-top:14px;align-items:start">
      ${card(`<b style="font-size:13.5px">Sheet total / <span style="${TA};font-weight:700">மொத்தம்</span></b><table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-top:6px">
        ${row('Total rent', 'மொத்த வாடகை', inr(r.rent), 'font-weight:800')}
        ${fixedHeads(r).map((x) => row(x[0], x[1], inr(x[2]), 'color:' + C.mute)).join('')}
        ${row('Total expense', 'மொத்த செலவு', inr(r.expense), bold)}</table>
        <div style="margin-top:8px;padding:10px 12px;border-radius:6px;border:1px solid ${C.line};background:${C.soft};display:flex;justify-content:space-between;align-items:center"><b style="font-size:13px">Balance<div style="${TA};font-size:10px;color:${C.mute};font-weight:400">பேலன்ஸ்</div></b><b style="font-size:24px;color:${r.balance < 0 ? C.bad : C.ok}">${inr(r.balance)}</b></div>`)}
      ${card(`<b style="font-size:13.5px">Driver account / <span style="${TA};font-weight:700">டிரைவர் கணக்கு</span></b><table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-top:6px">${row('Driver spent', 'டிரைவர் செலவு', inr(r.driverSpent))}${row('Less advance', 'அட்வான்ஸ் கழித்து', inr(-r.advance))}</table>${verdict}`)}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:60px;margin-top:34px;font-size:11px;color:${C.mute}"><div style="border-top:1px solid ${C.ink};padding-top:5px">Driver signature / டிரைவர் கையொப்பம்</div><div style="border-top:1px solid ${C.ink};padding-top:5px">Office signature / ஆபிஸ் கையொப்பம்</div></div>
    <div style="margin-top:10px;font-size:10px;color:${C.mute}">Line-by-line details of diesel, RTO, PC, other expenses, payments and advances are on the next page. / விவரங்கள் அடுத்த பக்கத்தில்.</div>`)

  // ---------- page 2: details ----------
  const tbl = (cols: [string, string, boolean][], rows: string, foot = '') =>
    `<table style="${tb}"><tr>${cols.map((c) => `<th style="${th};${c[2] ? nr : ''}">${L(c[0], c[1])}</th>`).join('')}</tr>${rows}${foot}</table>`
  const tot = (span: number, label: string, v: string, span2 = 0) =>
    `<tr><td colspan="${span}" style="${td};font-weight:800">${label}</td><td style="${td};${nr};font-weight:800">${v}</td>${span2 ? `<td colspan="${span2}" style="${td}"></td>` : ''}</tr>`
  const lineTable = (k: CatKey) => {
    const ls = s.lines[k] || []
    if (!ls.length) return ''
    const c = CATS.find((x) => x.k === k)!
    return `<div>${sec(c.en, c.ta)}${tbl([['#', '', false], [c.place ? 'Location' : 'Details', c.place ? 'இடம்' : 'விவரம்', false], ['Amount', 'அமௌண்ட்', true], ['By', 'யார்', false]],
      ls.map((x, i) => `<tr><td style="${td}">${i + 1}</td><td style="${td}">${e(x.desc || '')}</td><td style="${td};${nr}">${inr(num(x.amount))}</td><td style="${td};color:${C.mute}">${x.by === 'driver' ? 'D' : 'O'}</td></tr>`).join(''),
      tot(2, 'Total / மொத்தம்', inr(r.cat[k]), 1))}</div>`
  }
  const pays = s.loads.flatMap((l, i) => (l.payments || []).map((p) => `<tr><td style="${td}">${i + 1}. ${e(loadRoute(l))}</td><td style="${td}">${fmtDate(p.date)}</td><td style="${td}">${PM[p.mode] || e(p.mode)}</td><td style="${td}">${e(p.note || '')}</td><td style="${td};${nr}">${inr(num(p.amount))}</td></tr>`)).join('')
  const dies = (s.lines.diesel || []).map((x, i) => `<tr><td style="${td}">${i + 1}</td><td style="${td}">${fmtDate(x.date)}</td><td style="${td}">${e(x.desc || '')}</td><td style="${td};${nr}">${x.litres ? nf(num(x.litres)) + ' L' : ''}</td><td style="${td};${nr}">${x.rate || ''}</td><td style="${td};${nr}">${inr(num(x.amount))}</td><td style="${td}">${by(x.by)}</td></tr>`).join('')
  const drvItems = r.driverItems.map((x) => row(x[0], x[1], inr(x[2]), 'color:' + C.mute)).join('')
  const grid2 = (a: string, b: string) => (a || b ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start">${a ? `<div>${a}</div>` : '<div></div>'}${b || '<div></div>'}</div>` : '')
  const grid3 = (...xs: string[]) => {
    xs = xs.filter(Boolean)
    return xs.length ? `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start">${xs.join('')}</div>` : ''
  }
  const p2 = page(`${top('DETAILS · <span style="' + TA + ';letter-spacing:0">விவரங்கள்</span>')}
    <div style="font-size:9.5px;color:${C.mute};margin-top:4px">By: D = Driver paid / டிரைவர், O = Office paid / ஆபிஸ்</div>
    ${grid3(lineTable('rto'), lineTable('pc'), lineTable('other'))}
    ${grid3(lineTable('toll'), lineTable('extra'), lineTable('naka'), lineTable('workshop'))}
    ${dies ? `<div>${sec('Diesel', 'டீசல்')}${tbl([['#', '', false], ['Date', 'தேதி', false], ['Place', 'ஊர்', false], ['Litres', 'லிட்டர்', true], ['Rate', 'விலை', true], ['Amount', 'அமௌண்ட்', true], ['Paid by', 'யார் கொடுத்தது', false]], dies, `<tr><td colspan="3" style="${td};font-weight:800">Total / மொத்தம்</td><td style="${td};${nr};font-weight:800">${nf(r.litres)} L</td><td style="${td}"></td><td style="${td};${nr};font-weight:800">${inr(r.cat.diesel)}</td><td style="${td}"></td></tr>`)}</div>` : ''}
    ${pays ? `<div>${sec('Rent payments', 'வாடகை வசூல்')}${tbl([['Load', 'லோடு', false], ['Date', 'தேதி', false], ['How received', 'எப்படி', false], ['Remarks', 'குறிப்பு', false], ['Amount', 'அமௌண்ட்', true]], pays, tot(4, `Received / வந்தது · still to come ${inr(r.pending)}`, inr(r.accRecv + r.drvRecv)))}</div>` : ''}
    ${grid2(advanceTable(s, r),
      `<div>${sec('Driver account breakdown', 'டிரைவர் கணக்கு விவரம்')}${card(`<table style="width:100%;border-collapse:collapse;font-size:11.5px">${drvItems}${row('Driver spent', 'டிரைவர் செலவு', inr(r.driverSpent), bold)}${row('Less advance', 'அட்வான்ஸ் கழித்து', inr(-r.advance))}${row(settleEn, settleTa, inr(Math.abs(r.settle)), bold)}</table>`, 'padding:8px 12px')}</div>`)}`)
  return [p1, p2]
}

function memoPage(s: Sheet): string {
  const r = calc(s)
  const open = !s.closed
  const way: Record<string, string> = { account: 'Account', cheque: 'Cheque', gpay: 'GPay', driver: 'Driver rent collection' }
  const line = (l: string, v: string, st = '') => `<div style="display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-bottom:1px solid ${C.line};${st}"><span>${l}</span><span style="${nr}">${v}</span></div>`
  const subBox = (l: string, v: string, col = C.ink, big = false) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px;padding:8px 10px;border:1px solid ${C.line};border-radius:6px;background:${C.soft};font-weight:800;${big ? 'font-size:13px' : ''}"><span>${l}</span><span style="${nr};color:${col};${big ? 'font-size:15px' : ''}">${v}</span></div>`
  const h3 = (en: string, t: string, col: string) => `<div style="margin:14px 0 6px;padding-bottom:4px;border-bottom:1px solid ${C.ink}"><b style="font-size:13px;color:${col}">${en}</b> ${ta(t, 10.5)}</div>`

  const loads = s.loads.map((l, i) => {
    const ps = (l.payments || []).filter((p) => num(p.amount))
    const left = num(l.rent) - ps.reduce((a, p) => a + num(p.amount), 0)
    const meta = [fmtDate(l.date), l.goods, num(l.ton) ? l.ton + ' t' : ''].filter(Boolean).map(e).join(' · ')
    return `<div style="padding:7px 0;border-bottom:1px solid ${C.line}">
      <div style="display:flex;justify-content:space-between;font-weight:800;font-size:12.5px"><span>${i + 1}. ${e(loadRoute(l))}</span><span style="${nr}">${inr(num(l.rent))}</span></div>
      ${meta ? `<div style="font-size:10px;color:${C.mute}">${meta}</div>` : ''}
      ${ps.map((p) => {
        const drv = p.mode === 'driver'
        const label = drv
          ? `Driver rent collection ${ta('டிரைவர் வாடகை வாங்கியது', 9.5)}${p.date ? ' · ' + fmtDate(p.date) : ''}${isComm(p.note) ? ` <b style="color:${C.warn};font-size:9.5px">COMM</b>` : ''}`
          : `${way[p.mode] || e(p.mode)}${p.date ? ' · ' + fmtDate(p.date) : ''}${isComm(p.note) ? ' <i>(comm)</i>' : ''}`
        return `<div style="display:flex;justify-content:space-between;font-size:10.5px;padding-left:12px"><span>${label}</span><span style="${nr}">${inr(num(p.amount))}</span></div>`
      }).join('')}
      ${num(l.rent) && left > 0 ? `<div style="display:flex;justify-content:space-between;font-size:10.5px;padding-left:12px;color:${C.warn};font-weight:700"><span>Pending ${ta('பெண்டிங்', 9.5)}</span><span style="${nr}">${inr(left)}</span></div>` : ''}
    </div>`
  }).join('')

  const dc = drvCollections(s)
  const advLines = (s.advances || []).filter((a) => num(a.amount)).map((a) => line([fmtDate(a.date), e(a.mode)].filter(Boolean).join(' · '), inr(num(a.amount)))).join('')
  const dcLines = dc.map((c) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid ${C.line}"><span>Load ${c.load} · ${e(c.route)}${c.date ? ' · ' + fmtDate(c.date) : ''}</span>${c.comm ? `<b style="color:${C.warn};font-size:9.5px;align-self:center">COMM</b>` : ''}<span style="${nr};margin-left:auto">${inr(c.amount)}</span></div>`).join('')
  const comm = s.commBy === 'driver' ? r.comm : 0
  const left = `${h3('Driver advance', 'டிரைவர் அட்வான்ஸ்', C.purple)}
    <div style="font-size:10.5px;font-weight:700;color:${C.mute};margin:4px 0 2px">1 · Cash / GPay advance ${ta('கேஷ் / ஜிபே', 9.5)}</div>
    ${advLines || `<div style="color:${C.mute};padding:4px 0">—</div>`}
    ${subBox('Subtotal · <span style="' + TA + '">கேஷ் / ஜிபே</span>', inr(r.advManual))}
    ${dc.length ? `<div style="font-size:10.5px;font-weight:700;color:${C.mute};margin:10px 0 2px">2 · Driver rent collection ${ta('டிரைவர் வாடகை வாங்கியது', 9.5)}</div>${dcLines}${subBox('Subtotal · <span style="' + TA + '">வாடகை வாங்கியது</span>', inr(r.drvRecv))}` : ''}
    ${subBox(`Total driver advance ${ta('மொத்த டிரைவர் அட்வான்ஸ்', 9.5)}`, inr(r.advance), C.purple, true)}
    ${h3('Driver', 'டிரைவர்', C.purple)}
    ${line(`Bata (${r.bataPct}%) ${ta('படி', 9.5)}`, inr(r.bata))}
    ${comm ? line(`Commission (${r.commPct}%) ${ta('கமிஷன்', 9.5)}`, inr(comm)) : ''}
    ${subBox(`Total to driver (${comm ? 'bata + commission' : 'bata'}) ${ta(comm ? 'டிரைவருக்கு மொத்தம் (படி + கமிஷன்)' : 'டிரைவருக்கு மொத்தம் (படி)', 9.5)}`, inr(r.bata + comm), C.purple, true)}`
  const blank = (en: string, t: string, b = false) => `<div style="display:flex;align-items:flex-end;gap:10px;padding:9px 0 0"><span style="flex:none;${b ? 'font-weight:800' : ''}">${en} ${t ? ta(t, 9.5) : ''}</span><span style="flex:1;border-bottom:1px solid ${C.ink};height:14px"></span></div>`
  const [sEn, sTa] = settleWords(r.settle)
  const right = open
    ? `${h3('Fill on paper', 'பேப்பரில் எழுதவும்', C.ink)}
      ${blank('Diesel (driver)', 'டீசல்')}${blank('RTO', 'ஆர்.டி.ஓ')}${blank('PC', 'பி.சி')}${blank('Naka', 'நாக்கா')}${blank('Extra bata', 'பின்படி')}${blank('Loading', 'லோடிங்')}${blank('Unloading', 'அன்லோடிங்')}${blank('Other', 'இதர செலவு')}${blank('End km', 'எண்ட் கி.மீ')}
      <div style="height:8px"></div>${blank('Total driver spent', '', true)}${blank('Pay driver / Driver returns', '', true)}`
    : `${h3('Driver account', 'டிரைவர் கணக்கு', C.ink)}
      ${line(`Driver spent ${ta('டிரைவர் செலவு', 9.5)}`, inr(r.driverSpent))}
      ${line(`Less advance ${ta('அட்வான்ஸ் கழித்து', 9.5)}`, inr(-r.advance))}
      <div style="margin-top:10px;padding:12px;border:1px solid ${C.line};border-radius:6px;background:${C.soft};display:flex;justify-content:space-between;align-items:center"><b style="font-size:13px">${sEn}<div style="${TA};font-size:10px;color:${C.mute};font-weight:400">${sTa}</div></b><b style="font-size:24px;color:${C.purple}">${inr(Math.abs(r.settle))}</b></div>`

  return page(`${header(s, 'Driver account memo', 'டிரைவர் கணக்கு மெமோ')}
    ${strip([['START', 'ஸ்டார்ட்', fmtDate(s.from)], ['START KM', 'ஸ்டார்ட் கி.மீ', num(s.startKm) ? nf(num(s.startKm)) : ''], ['DRIVER', 'டிரைவர்', e(drivers(s))]])}
    ${h3('Loads and rent', 'லோடு / வாடகை', C.ok)}
    ${loads}
    ${line(`<b>Total rent</b> ${ta('மொத்த வாடகை', 9.5)}`, `<b>${inr(r.rent)}</b>`)}
    ${line(`Came to account ${ta('அக்கவுண்டில் வந்தது', 9.5)}`, inr(r.accRecv))}
    ${line(`Driver rent collection ${ta('டிரைவர் வாடகை வாங்கியது', 9.5)}`, inr(r.drvRecv))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;align-items:start;margin-top:4px"><div>${left}</div><div>${right}</div></div>
    <div style="margin-top:18px;font-size:10px;color:${C.mute}">Made ${fmtDate(today())} · ${open ? 'before driver settlement' : 'sheet closed'}</div>`)
}

/** Render HTML pages into an A4 PDF with the footer on every page. */
async function render(parts: string[], foot: string, file: string, landscape = false) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  try { await document.fonts.ready } catch { /* fonts are a nicety */ }
  const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4', compress: true })
  const pw = pdf.internal.pageSize.getWidth()
  const ph = pdf.internal.pageSize.getHeight()
  for (let i = 0; i < parts.length; i++) {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:-12000px;top:0;z-index:-1'
    box.innerHTML = parts[i]
    document.body.appendChild(box)
    const canvas = await html2canvas(box.firstElementChild as HTMLElement, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
    box.remove()
    // always one page per part: full width, or shrunk to fit above the footer when the content is long
    let w = pw
    let h = (canvas.height * pw) / canvas.width
    const maxH = ph - 26
    if (h > maxH) { w = (w * maxH) / h; h = maxH }
    if (i) pdf.addPage()
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (pw - w) / 2, 0, w, h)
    pdf.setDrawColor(225, 229, 238)
    pdf.line(22, ph - 20, pw - 22, ph - 20)
    pdf.setFontSize(8)
    pdf.setTextColor(103, 104, 121)
    pdf.text(foot, 22, ph - 9)
    pdf.text(`Printed ${fmtDate(today())}  ·  Page ${i + 1} of ${parts.length}`, pw - 22, ph - 9, { align: 'right' })
  }
  pdf.save(file)
}

const fileBase = (s: Sheet) => `${s.no || 'trip-sheet'}_${String(s.vehicle || '').replace(/\s+/g, '')}`.replace(/_$/, '')
const footOf = (s: Sheet) => ['PalaniMurugan Fleet Accounts', s.no, s.vehicle].filter(Boolean).join(' · ')

/** Trip sheet PDF (two pages). */
export async function downloadPdf(s: Sheet) {
  await render(sheetPages(s), footOf(s), fileBase(s) + '.pdf')
}

/** Driver account memo PDF (one page), sent before settling. */
export async function downloadMemoPdf(s: Sheet) {
  await render([memoPage(s)], footOf(s), fileBase(s) + '_driver-memo.pdf')
}

/** A4 landscape PDF of a plain table (Reports). First row is the header; long tables run over pages. */
export async function downloadTablePdf(title: string, sub: string, rows: (string | number | null | undefined)[][], file: string, biz = 'PalaniMurugan Transport') {
  const [head, ...body] = rows
  const PER = 26
  const pages = Math.max(1, Math.ceil(body.length / PER))
  const cell = (v: unknown, isTh: boolean) => {
    const n = typeof v === 'number'
    const txt = n ? (Number.isInteger(v) ? (v as number).toLocaleString('en-IN') : (v as number).toFixed(2)) : esc(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : v)
    return `<${isTh ? 'th' : 'td'} style="padding:5px 7px;border-bottom:1px solid ${C.line};${isTh ? `background:${C.head};font-weight:700;text-align:left` : ''};${n ? 'text-align:right;font-variant-numeric:tabular-nums' : ''}">${txt}</${isTh ? 'th' : 'td'}>`
  }
  const parts: string[] = []
  for (let i = 0; i < pages; i++) {
    const part = body.slice(i * PER, (i + 1) * PER)
    parts.push(`<div style="width:1123px;box-sizing:border-box;padding:24px 30px;background:#fff;color:${C.ink};font-family:var(--font-body),'Segoe UI',sans-serif;font-size:12px">
      <div style="display:flex;justify-content:space-between;border-bottom:3px solid ${C.blue};padding-bottom:8px;margin-bottom:10px"><div><div style="font-size:19px;font-weight:800">${esc(title)}</div><div style="font-size:10.5px;color:${C.mute};font-weight:700">${esc(biz)} · ${esc(sub)}</div></div></div>
      <table style="border-collapse:collapse;width:100%"><thead><tr>${head.map((h) => cell(h, true)).join('')}</tr></thead><tbody>${part.map((r) => `<tr>${r.map((v) => cell(v, false)).join('')}</tr>`).join('')}</tbody></table></div>`)
  }
  await render(parts, `PalaniMurugan Fleet Accounts · ${title}`, file, true)
}
