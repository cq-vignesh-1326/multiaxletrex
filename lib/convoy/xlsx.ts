// A small Excel (.xlsx) writer: plain tables, bold header row, no extra library.
// An .xlsx file is a zip of XML parts; the zip here is "stored" (not compressed).
import { calc } from './calc'
import { CATS } from './constants'
import { fmtDate, num } from './format'
import type { Book } from './types'

export type Cell = string | number | null | undefined
export interface XSheet { name: string; rows: Cell[][] }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

function sheetXml(rows: Cell[][]) {
  const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = `${col(ci)}${ri + 1}`
    const st = ri === 0 ? ' s="1"' : ''
    if (v == null || v === '') return ''
    if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`
    // every date as dd/mm/yyyy
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = fmtDate(v)
    return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`
  }).join('')}</row>`).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${body}</sheetData></worksheet>`
}

// ---------- zip (stored) ----------
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

function zip(files: { name: string; data: string }[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let off = 0
  files.forEach((f) => {
    const name = enc.encode(f.name)
    const data = enc.encode(f.data)
    const crc = crc32(data)
    const h = new DataView(new ArrayBuffer(30))
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true)
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true)
    parts.push(new Uint8Array(h.buffer), name, data)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true)
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true)
    c.setUint32(42, off, true)
    central.push(new Uint8Array(c.buffer), name)
    off += 30 + name.length + data.length
  })
  const csize = central.reduce((a, b) => a + b.length, 0)
  const e = new DataView(new ArrayBuffer(22))
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true)
  e.setUint32(12, csize, true); e.setUint32(16, off, true)
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)] as BlobPart[], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function xlsx(sheets: XSheet[]): Blob {
  const names = sheets.map((s, i) => (s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || `Sheet${i + 1}`))
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows) })),
  ]
  return zip(files)
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

const n = (v: unknown) => (v == null || v === '' ? null : num(v))

/** Everything in the book, one tab per kind of record. */
export function bookSheets(b: Book): XSheet[] {
  const sorted = [...b.sheets].sort((x, y) => (x.from || '').localeCompare(y.from || '') || (x.no || '').localeCompare(y.no || ''))
  const trip: XSheet = { name: 'Trip sheets', rows: [['Sheet', 'Truck', 'Memo no.', 'Driver 1', 'Driver 2', 'Cleaner', 'From', 'To', 'Start km', 'End km', 'Km', 'Litres', 'km/L', 'Rent', 'Expense', 'Balance', 'Rent due', 'Driver: pay (+) / returns (−)', 'Driver settled', 'Settled on', 'Closed', 'Closed on', 'Closed by']] }
  const loads: XSheet = { name: 'Loads', rows: [['Sheet', 'Load', 'Date', 'From', 'To', 'Party', 'Goods', 'Tons', '₹ per ton', 'Rent', 'Received', 'Due', 'Loading', 'Unloading']] }
  const pays: XSheet = { name: 'Rent payments', rows: [['Sheet', 'Load', 'Party', 'Date', 'Way', 'Amount', 'Remark']] }
  const diesel: XSheet = { name: 'Diesel', rows: [['Sheet', 'Truck', 'Date', 'Pump / place', 'Litres', 'Rate', 'Amount', 'Paid by']] }
  const exp: XSheet = { name: 'Trip expenses', rows: [['Sheet', 'Truck', 'Head', 'Details', 'Amount', 'Paid by']] }
  const adv: XSheet = { name: 'Advances', rows: [['Sheet', 'Driver', 'Date', 'Mode', 'Note', 'Amount']] }
  sorted.forEach((s) => {
    const r = calc(s)
    trip.rows.push([s.no, s.vehicle, s.paperNo, s.driver ? 'D1 ' + s.driver : '', s.driver2 ? 'D2 ' + s.driver2 : '', s.cleaner, s.from, s.to, n(s.startKm), n(s.endKm), r.km || null, r.litres || null, r.mileage ? +r.mileage.toFixed(2) : null,
      r.rent, r.expense, r.balance, r.pending, Math.round(r.settle), s.settled ? 'Yes' : 'No', s.settledAt, s.closed ? 'Yes' : 'No', s.closedAt, s.closedBy])
    s.loads.forEach((l, i) => {
      const got = (l.payments || []).reduce((a, p) => a + num(p.amount), 0)
      loads.rows.push([s.no, i + 1, l.date, l.from, l.to, l.party, l.goods, n(l.ton), n(l.perTon), n(l.rent), got, Math.max(0, num(l.rent) - got), n(l.loading), n(l.unloading)])
      ;(l.payments || []).forEach((p) => pays.rows.push([s.no, i + 1, l.party, p.date, p.mode, n(p.amount), p.note]))
    })
    ;(s.lines.diesel || []).forEach((x) => diesel.rows.push([s.no, s.vehicle, x.date, x.desc, n(x.litres), n(x.rate), n(x.amount), x.by]))
    CATS.slice(1).forEach((c) => (s.lines[c.k] || []).forEach((x) => exp.rows.push([s.no, s.vehicle, c.en, x.desc, n(x.amount), x.by])))
    ;(s.advances || []).forEach((a) => adv.rows.push([s.no, s.driver, a.date, a.mode, a.note, n(a.amount)]))
  })
  return [
    trip, loads, pays, diesel, exp, adv,
    { name: 'Accounts', rows: [['Date', 'In / out', 'Head', 'Amount', 'Paid from', 'Truck', 'Note', 'Repeats monthly', 'Until'], ...b.entries.map((e) => [e.date, e.dir, e.head, n(e.amount), e.from, e.vehicle, e.note, e.repeat ? 'Yes' : '', e.until])] },
    { name: 'Driver ledger', rows: [['Date', 'Driver', 'Type', 'Amount', 'Note'], ...b.ledger.map((e) => [e.date, e.driver, e.type, n(e.amount), e.note])] },
    { name: 'Parties', rows: [['Name', 'Place', 'Phone', 'GST no.'], ...b.parties.map((p) => [p.name, p.place, p.phone, p.gst])] },
    { name: 'Drivers', rows: [['Name', 'Role', 'Phone', 'Licence until'], ...b.people.map((p) => [p.name, p.role, p.phone, p.licence])] },
    { name: 'Vehicles', rows: [['Number', 'Model'], ...b.vehicles.map((v) => [v.reg, v.model])] },
    { name: 'Papers', rows: [['Truck', 'Paper', 'Valid until'], ...b.papers.map((p) => [p.vehicle, p.kind, p.until])] },
    { name: 'Service and tyres', rows: [['Kind', 'Truck', 'Date', 'Work / position', 'Km', 'Next km', 'Next date', 'Note'], ...b.services.map((x) => [x.kind, x.vehicle, x.date, x.work, n(x.km), n(x.nextKm), x.nextDate, x.note])] },
  ]
}
