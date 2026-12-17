export type Range = 'all' | 'month' | 'lastMonth' | '30' | '90' | 'ytd' | 'custom'
export const PRESETS: Exclude<Range, 'custom'>[] = ['all', 'month', 'lastMonth', '30', '90', 'ytd']

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Inclusive [from, to] for a range; null means unbounded. */
export function rangeBounds(range: Range, from: string | null, to: string | null, now = new Date()): [string | null, string | null] {
  const y = now.getFullYear()
  const m = now.getMonth()
  switch (range) {
    case 'all':
      return [null, null]
    case 'month':
      return [isoDate(new Date(y, m, 1)), isoDate(new Date(y, m + 1, 0))]
    case 'lastMonth':
      return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))]
    case 'ytd':
      return [`${y}-01-01`, null]
    case '30':
    case '90':
      return [isoDate(new Date(y, m, now.getDate() - Number(range) + 1)), null]
    case 'custom':
      return [from, to]
  }
}
