'use client'

import { useState } from 'react'
import { B, Modal } from './ui'

export function PartyForm({ init, onClose, onSave }: { init?: { name: string; place: string; phone: string; gst: string }; onClose: () => void; onSave: (v: { name: string; place: string; phone: string; gst: string }) => void }) {
  const [f, setF] = useState(init || { name: '', place: '', phone: '', gst: '' })
  const fld = (k: keyof typeof f, en: string, ta: string, mode?: 'tel') => (
    <div className="f"><label htmlFor={'pf-' + k}>{en} <span className="ta">{ta}</span></label><input id={'pf-' + k} inputMode={mode} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  )
  return (
    <Modal label="Party" onClose={onClose}>
      <h3>{init ? <B en="Party details" ta="பார்ட்டி விவரம்" /> : <B en="Add party" ta="பார்ட்டி சேர்" />}</h3>
      {fld('name', 'Name', 'பெயர்')}{fld('place', 'Place', 'ஊர்')}{fld('phone', 'Phone', 'போன்', 'tel')}{fld('gst', 'GST no.', 'GST எண்')}
      <div className="m-acts">
        <button type="button" className="ghost" onClick={onClose}><B en="Cancel" ta="கேன்சல்" /></button>
        <button type="button" className="btn" disabled={!f.name.trim()} onClick={() => onSave({ name: f.name.trim(), place: f.place.trim(), phone: f.phone.trim(), gst: f.gst.trim() })}><B en="Save" ta="சேவ்" /></button>
      </div>
    </Modal>
  )
}
