export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MON_TA = ['ஜன', 'பிப்', 'மார்ச்', 'ஏப்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆக', 'செப்', 'அக்', 'நவ', 'டிச']

export const uid = () => Math.random().toString(36).slice(2, 9)

export const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''))
  return isFinite(n) ? n : 0
}

export const inr = (n: number) => (n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n || 0)).toLocaleString('en-IN')
export const nf = (n: number) => Math.round(n || 0).toLocaleString('en-IN')

// One date format everywhere (screens, PDF, WhatsApp, Excel): 2026-03-06 → 06/03/2026
export const fmtDate = (s?: string) => {
  if (!s) return ''
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (!m) return s
  return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`
}
/** Same as fmtDate, with a dash when there is no date (tables). */
export const fmtD = (s?: string) => fmtDate(s) || '—'
/** "06/03/2026 – 20/03/2026"; one end only when the other is missing. */
export const fmtRange = (a?: string, b?: string) => (a && b ? `${fmtDate(a)} – ${fmtDate(b)}` : a || b ? fmtDate(a || b) : '—')

export const today = () => new Date().toISOString().slice(0, 10)

export const monLbl = (k: string) => {
  if (k === 'Undated') return 'Undated / தேதி இல்லை'
  const [y, m] = k.split('-')
  return `${MON[+m - 1]} ${y} / ${MON_TA[+m - 1]}`
}

/** Bilingual label for plain text (options, placeholders, toasts). */
export const T = (en: string, ta: string) => `${en} / ${ta}`
