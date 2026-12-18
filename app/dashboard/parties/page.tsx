'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { inr, T, uid } from '@/lib/convoy/format'
import { parties, partyKey } from '@/lib/convoy/parties'
import { useBook } from '@/components/convoy/BookProvider'
import { PartyForm } from '@/components/convoy/PartyForm'
import { B, Head, useMedia } from '@/components/convoy/ui'

export default function PartiesPage() {
  const { book, mutate, toast, can } = useBook()
  const router = useRouter()
  const phone = useMedia('(max-width:760px)')
  const [q, setQ] = useState('')
  const [only, setOnly] = useState(false)
  const [add, setAdd] = useState(false)
  const all = parties(book)
  const list = all.filter((p) => (!only || p.due) && (!q.trim() || (p.name + ' ' + (p.rec?.place || '')).toLowerCase().includes(q.trim().toLowerCase())))
  const due = all.reduce((a, p) => a + p.due, 0)
  const open = (key: string) => router.push(`/dashboard/parties/${encodeURIComponent(key)}`)

  return (
    <>
      <Head title={<B en="Parties" ta="பார்ட்டி கணக்கு" />} sub={<B en={`${all.length} parties · ${inr(due)} pending`} ta="பார்ட்டி · பெண்டிங்" />}>
        {can.edit && <button type="button" className="btn" onClick={() => setAdd(true)}>+ <B en="Add party" ta="பார்ட்டி சேர்" /></button>}
      </Head>
      <div className="filters">
        <label className="search grow">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Search party or place', 'பார்ட்டி / ஊர் தேடு')} aria-label="Search parties" />
        </label>
        <div className="chips">
          <button type="button" className={!only ? 'on' : ''} onClick={() => setOnly(false)}><B en="All" ta="எல்லாம்" /> <b>{all.length}</b></button>
          <button type="button" className={only ? 'on' : ''} onClick={() => setOnly(true)}><B en="Pending" ta="பெண்டிங்" /> <b>{all.filter((p) => p.due).length}</b></button>
        </div>
      </div>
      <section className="panel">
        {!list.length ? (
          <div className="empty"><B en="No parties yet. Type the party's name on each load (Loads and rent → Party) and it appears here." ta="லோடில் பார்ட்டி பெயர் போட்டால் இங்கே வரும்." /></div>
        ) : phone ? (
          <div className="cards-ph">
            {list.map((p) => (
              <button type="button" className="scard" key={p.key} onClick={() => open(p.key)}>
                <span className="sc-t"><b>{p.name}</b><b className={`num ${p.due ? 'warn' : 'ok'}`}>{p.due ? inr(p.due) : '✓'}</b></span>
                <span className="note">{[p.rec?.place, p.rec?.phone].filter(Boolean).join(' · ') || '—'} · {p.loads.length} <B en="loads" ta="லோடு" />{p.due ? <> · <B en={`oldest ${p.oldest} days`} ta="நாள்" /></> : null}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="tblwrap">
            <table>
              <thead><tr>
                <th>Party<span className="ta">பார்ட்டி</span></th><th>Place<span className="ta">ஊர்</span></th><th>Phone<span className="ta">போன்</span></th>
                <th className="num">Loads<span className="ta">லோடு</span></th><th className="num">Total rent<span className="ta">மொத்த வாடகை</span></th>
                <th className="num">Pending<span className="ta">பெண்டிங்</span></th><th className="num">Oldest due<span className="ta">பழைய பெண்டிங்</span></th>
              </tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.key} className="click" onClick={() => open(p.key)}>
                    <td><b>{p.name}</b></td><td>{p.rec?.place || '—'}</td><td>{p.rec?.phone || '—'}</td>
                    <td className="num">{p.loads.length}</td><td className="num">{inr(p.rent)}</td>
                    <td className="num">{p.due ? <b className="warn">{inr(p.due)}</b> : <span className="ok">✓</span>}</td>
                    <td className="num">{p.due ? <span className={p.oldest >= 30 ? 'warn' : ''}>{p.oldest} <B en="days" ta="நாள்" /></span> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {add && <PartyForm onClose={() => setAdd(false)} onSave={(v) => {
        if (all.some((p) => p.key === partyKey(v.name))) { toast('That party is already in the list / ஏற்கனவே உள்ளது'); return }
        mutate((b) => { b.parties.push({ id: uid(), ...v }) })
        toast('Party added / சேர்க்கப்பட்டது')
        setAdd(false)
      }} />}
    </>
  )
}
