'use client'

import { useEffect, useState } from 'react'
import { useBook } from './BookProvider'
import { B, Modal } from './ui'

interface H { at: string; user: string; changes: { label: string; from: string; to: string }[] }

const when = (iso: string) => {
  const d = new Date(iso)
  return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Last change on the sheet and "See all": who changed which amount, from what to what, and when. */
export function ChangeHistory({ sheetId }: { sheetId: string }) {
  const { saving } = useBook()
  const [list, setList] = useState<H[] | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (saving) return
    let live = true
    fetch(`/api/history/${sheetId}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { history: [] }))
      .then((d) => { if (live) setList(d.history) })
      .catch(() => {})
    return () => { live = false }
  }, [sheetId, saving])
  const line = (h: H, c: H['changes'][number], k: number) => (
    <li key={k}><span>{h.user} · {c.label} {c.from} → {c.to}</span><span className="note">{when(h.at)}</span></li>
  )
  const last = list?.[0]
  return (
    <div className="panel hist">
      <div className="hist-h"><B en="Change history" ta="மாற்றங்கள்" /></div>
      {!list ? <div className="note">…</div> : !last ? <div className="note"><B en="No changes since the sheet was made" ta="மாற்றம் இல்லை" /></div> : (
        <>
          <ul>{last.changes.slice(0, 2).map((c, k) => line(last, c, k))}{last.changes.length > 2 && <li className="note">+{last.changes.length - 2} <B en="more" ta="மேலும்" /></li>}</ul>
          <button type="button" className="link" onClick={() => setAll(true)}><B en="See all" ta="எல்லாம் பார்" /></button>
        </>
      )}
      {all && list && (
        <Modal label="Change history" onClose={() => setAll(false)} wide>
          <h3><B en="Change history" ta="மாற்றங்கள்" /></h3>
          <ul className="hist-all">{list.flatMap((h, i) => h.changes.map((c, k) => line(h, c, i * 100 + k)))}</ul>
          <div className="m-acts"><button type="button" className="btn" onClick={() => setAll(false)}><B en="Close" ta="க்ளோஸ்" /></button></div>
        </Modal>
      )}
    </div>
  )
}
