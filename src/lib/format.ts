import type { Lang } from './i18n'

const MINUS = '\u2212'

export function fmtR(r: number | null | undefined, opts: { sign?: boolean; unit?: boolean } = {}) {
  if (r === null || r === undefined || Number.isNaN(r)) return '—'
  const { sign = true, unit = true } = opts
  const abs = Math.abs(r)
  // Only decimals lose their trailing zeros: 1.50 → 1.5, but 100 stays 100.
  const body = abs >= 100 ? abs.toFixed(0) : abs.toFixed(2).replace(/\.?0+$/, '')
  const prefix = r < 0 ? MINUS : r > 0 && sign ? '+' : ''
  return `${prefix}${body}${unit ? 'R' : ''}`
}

export const fmtNum = (x: number | null | undefined) =>
  x === null || x === undefined ? '—' : x === Infinity ? '∞' : String(Math.round(x * 100) / 100)

export const fmtPct = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`)

export function fmtDate(iso: string | null, lang: Lang, withYear = false) {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

export function fmtMonth(ym: string, lang: Lang) {
  const d = new Date(`${ym}-01T00:00:00`)
  return d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { month: 'short', year: '2-digit' })
}

export const tone = (r: number | null | undefined) =>
  r === null || r === undefined || r === 0 ? 'text-muted' : r > 0 ? 'text-pos' : 'text-neg'
