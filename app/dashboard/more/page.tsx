'use client'

import Link from 'next/link'
import { NAV, SyncStatus } from '@/components/convoy/Shell'
import { B, Head } from '@/components/convoy/ui'

/** Phone "More": big buttons for the pages that are not in the bottom bar. */
export default function MorePage() {
  const rest = [...NAV.filter((n) => !n.phone), { href: '/dashboard/settings', en: 'Settings', ta: 'செட்டிங்ஸ்' }]
  return (
    <>
      <Head title={<B en="More" ta="மேலும்" />} sub={<SyncStatus />} />
      <div className="morebtns">
        {rest.map((n) => (
          <Link key={n.href} href={n.href} className="morebtn">{n.en}<span className="ta">{n.ta}</span><span aria-hidden="true">›</span></Link>
        ))}
      </div>
    </>
  )
}
