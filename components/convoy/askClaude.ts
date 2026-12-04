import { today } from '@/lib/convoy/format'
import type { QFill } from '@/lib/convoy/smart'

async function ask(body: object): Promise<QFill[]> {
  const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ today: today(), ...body }) })
  if (!res.ok) throw new Error(`ask ${res.status}`)
  return (await res.json()).entries
}

export const askText = (text: string) => ask({ text })

/** Shrinks the photo (long side 2000 px) so it uploads quickly on mobile data, then asks Claude to read it. */
export async function askPhoto(file: File): Promise<QFill[]> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    return await ask({ image: { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] } })
  } finally {
    URL.revokeObjectURL(url)
  }
}
