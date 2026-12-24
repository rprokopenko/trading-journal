import { distinctValues, equityCurve, isClosed, summarize, type EquityPoint, type Summary } from './stats'
import type { NumberedTrade, Strategy, Trade } from './types'

export const DIMENSIONS = ['year', 'month', 'weekday', 'symbol', 'setup', 'move', 'direction', 'strategy'] as const
export type Dimension = (typeof DIMENSIONS)[number]

export interface CompareGroup {
  key: string
  label: string
  s: Summary
  curve: EquityPoint[]
  trades: NumberedTrade[]
}

const NONE = ''
/** A trade belongs to the day it closed, as on the other pages. */
const dateOf = (t: Trade) => t.closed_at ?? t.opened_at

/** Which groups a trade falls into. */
function keysOf(t: Trade, by: Dimension): string[] {
  switch (by) {
    case 'year':
      return [dateOf(t)?.slice(0, 4) ?? NONE]
    case 'month':
      return [dateOf(t)?.slice(5, 7) ?? NONE]
    case 'weekday': {
      const d = t.opened_at ?? t.closed_at
      return [d ? String((new Date(`${d}T00:00:00`).getDay() + 6) % 7) : NONE] // 0 = Monday
    }
    case 'symbol':
      return [t.symbol]
    case 'setup':
      return t.setups.length ? t.setups : [NONE]
    case 'move':
      return t.move_types.length ? t.move_types : [NONE]
    case 'direction':
      return [t.direction ?? NONE]
    case 'strategy':
      return [t.strategy_id]
  }
}

/** Splits closed trades into groups to compare. Dates keep calendar order, the rest go by number of trades. */
export function compareGroups(
  trades: NumberedTrade[],
  by: Dimension,
  opts: { locale: string; strategies: Strategy[]; label(kind: 'noDate' | 'noTag' | 'long' | 'short'): string },
): CompareGroup[] {
  const closed = trades.filter(isClosed)
  const keys = distinctValues(closed.length ? closed : [], (t) => keysOf(t, by).map((k) => k || ' '))
  if (by === 'year' || by === 'month' || by === 'weekday') keys.sort((a, b) => (a === ' ' ? 1 : b === ' ' ? -1 : a.localeCompare(b)))
  if (by === 'strategy') keys.sort((a, b) => opts.strategies.findIndex((s) => s.id === a) - opts.strategies.findIndex((s) => s.id === b))

  const dated = by === 'year' || by === 'month' || by === 'weekday'
  const labelOf = (k: string) => {
    if (k === NONE) return dated ? opts.label('noDate') : by === 'setup' || by === 'move' ? opts.label('noTag') : '—'
    if (by === 'month') return new Date(2024, Number(k) - 1, 1).toLocaleDateString(opts.locale, { month: 'long' })
    if (by === 'weekday') return new Date(2024, 0, 1 + Number(k)).toLocaleDateString(opts.locale, { weekday: 'long' })
    if (by === 'direction') return opts.label(k as 'long' | 'short')
    if (by === 'strategy') return opts.strategies.find((s) => s.id === k)?.name ?? '—'
    return k
  }
  return keys.map((raw) => {
    const key = raw === ' ' ? NONE : raw
    const own = closed.filter((t) => keysOf(t, by).includes(key))
    const label = labelOf(key)
    return { key, label: label.charAt(0).toUpperCase() + label.slice(1), s: summarize(own), curve: equityCurve(own), trades: own }
  })
}

/** Round axis ticks that cover [lo, hi], about `count` of them. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw)!
  const out: number[] = []
  for (let i = Math.floor(lo / step); i <= Math.ceil(hi / step); i++) out.push(Math.round(i * step * 1000) / 1000)
  return out.length > 1 ? out : [0, step]
}
