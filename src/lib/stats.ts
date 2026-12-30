import type { NumberedTrade, Trade } from './types'

export const isClosed = (t: Trade) => (t.result === 'take' || t.result === 'loss' || t.result === 'breakeven') && t.rr !== null

/** Tags that mark a trade as a mistake: "Mistake", "Ошибка входа" and the like. */
const MISTAKE_TAG = /^(mistake|error|ошибк|помилк)/i
export const isMistakeTag = (tag: string) => MISTAKE_TAG.test(tag.trim())
/** A closed trade tagged as a mistake. Missed trades are counted on their own, even when tagged. */
export const isMistake = (t: Trade) => isClosed(t) && [...t.setups, ...t.move_types].some(isMistakeTag)

/** Chronological numbering, like "Trade #" in a paper journal. */
export function numberTrades(trades: Trade[]): NumberedTrade[] {
  return [...trades]
    .sort((a, b) => (a.opened_at ?? '9').localeCompare(b.opened_at ?? '9') || a.created_at.localeCompare(b.created_at))
    .map((t, i) => ({ ...t, n: i + 1 }))
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d
const dateOf = (t: Trade) => t.closed_at ?? t.opened_at ?? t.created_at.slice(0, 10)

export interface Summary {
  total: number
  closed: number
  missed: number
  wins: number
  losses: number
  breakeven: number
  winRate: number | null
  netR: number
  expectancy: number | null
  avgWin: number | null
  avgLoss: number | null
  profitFactor: number | null
  maxDrawdown: number
  bestWinStreak: number
  worstLossStreak: number
  currentStreak: number // positive = wins, negative = losses
  missedPotential: number
  avgPotential: number | null
  captureRatio: number | null // realised R on winners / their planned R
}

/** Wins ÷ (wins + losses). Breakevens (R = 0) count toward neither side. */
export function winRateOf(rs: number[]): number | null {
  const wins = rs.filter((r) => r > 0).length
  const decided = wins + rs.filter((r) => r < 0).length
  return decided ? wins / decided : null
}

export function summarize(trades: Trade[]): Summary {
  const closed = trades.filter(isClosed).sort((a, b) => dateOf(a).localeCompare(dateOf(b)))
  const rs = closed.map((t) => t.rr as number)
  const winsR = rs.filter((r) => r > 0)
  const lossR = rs.filter((r) => r < 0)
  const missed = trades.filter((t) => t.result === 'missed')

  let peak = 0
  let equity = 0
  let maxDd = 0
  let streak = 0
  let bestW = 0
  let worstL = 0
  for (const r of rs) {
    equity += r
    peak = Math.max(peak, equity)
    maxDd = Math.max(maxDd, peak - equity)
    if (r > 0) streak = streak > 0 ? streak + 1 : 1
    else if (r < 0) streak = streak < 0 ? streak - 1 : -1
    else streak = 0
    bestW = Math.max(bestW, streak)
    worstL = Math.max(worstL, -streak)
  }

  const winners = closed.filter((t) => (t.rr as number) > 0 && t.potential_rr)
  const potentials = trades.map((t) => t.potential_rr).filter((x): x is number => x !== null && x > 0)

  return {
    total: trades.length,
    closed: closed.length,
    missed: missed.length,
    wins: winsR.length,
    losses: lossR.length,
    breakeven: rs.length - winsR.length - lossR.length,
    winRate: winRateOf(rs),
    netR: round(sum(rs)),
    expectancy: rs.length ? round(sum(rs) / rs.length) : null,
    avgWin: winsR.length ? round(sum(winsR) / winsR.length) : null,
    avgLoss: lossR.length ? round(sum(lossR) / lossR.length) : null,
    profitFactor: lossR.length ? round(sum(winsR) / Math.abs(sum(lossR))) : winsR.length ? Infinity : null,
    maxDrawdown: round(maxDd),
    bestWinStreak: bestW,
    worstLossStreak: worstL,
    currentStreak: streak,
    missedPotential: round(sum(missed.map((t) => t.potential_rr ?? 0))),
    avgPotential: potentials.length ? round(sum(potentials) / potentials.length) : null,
    captureRatio: winners.length
      ? round(sum(winners.map((t) => t.rr as number)) / sum(winners.map((t) => t.potential_rr as number)))
      : null,
  }
}

export interface Ideal {
  now: number
  mistakes: number
  /** What leaving the mistakes out adds: minus their result, so a winning mistake lowers it. */
  mistakesR: number
  missed: number
  missedR: number
  /** Missed trades without a planned R: they add nothing. */
  missedNoPlan: number
  would: number
}

/** The result with every mistake left out and every missed trade taken to its target. */
export function idealResult(trades: Trade[]): Ideal {
  const s = summarize(trades)
  const mistakes = trades.filter(isMistake)
  const mistakesR = round(0 - sum(mistakes.map((t) => t.rr as number)))
  return {
    now: s.netR,
    mistakes: mistakes.length,
    mistakesR,
    missed: s.missed,
    missedR: s.missedPotential,
    missedNoPlan: trades.filter((t) => t.result === 'missed' && t.potential_rr === null).length,
    would: round(s.netR + mistakesR + s.missedPotential),
  }
}

export interface EquityPoint {
  i: number
  n: number
  date: string
  r: number
  equity: number
  drawdown: number
}

export function equityCurve(trades: NumberedTrade[]): EquityPoint[] {
  const closed = trades.filter(isClosed).sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || a.n - b.n)
  let equity = 0
  let peak = 0
  const out: EquityPoint[] = [{ i: 0, n: 0, date: '', r: 0, equity: 0, drawdown: 0 }]
  closed.forEach((t, idx) => {
    equity = round(equity + (t.rr as number))
    peak = Math.max(peak, equity)
    out.push({ i: idx + 1, n: t.n, date: dateOf(t), r: t.rr as number, equity, drawdown: round(equity - peak) })
  })
  return out
}

export interface MonthBucket {
  month: string // YYYY-MM
  r: number
  trades: number
  winRate: number | null
}

export function byMonth(trades: Trade[]): MonthBucket[] {
  const map = new Map<string, number[]>()
  for (const t of trades.filter(isClosed)) {
    const m = dateOf(t).slice(0, 7)
    map.set(m, [...(map.get(m) ?? []), t.rr as number])
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, rs]) => ({
      month,
      r: round(sum(rs)),
      trades: rs.length,
      winRate: winRateOf(rs),
    }))
}

export interface GroupRow {
  key: string
  trades: number
  winRate: number | null
  netR: number
  expectancy: number | null
}

/** Performance per tag; a trade with several tags counts toward each. */
export function groupBy(trades: Trade[], keysOf: (t: Trade) => string[]): GroupRow[] {
  const map = new Map<string, number[]>()
  for (const t of trades.filter(isClosed)) {
    for (const k of keysOf(t)) map.set(k, [...(map.get(k) ?? []), t.rr as number])
  }
  return [...map.entries()]
    .map(([key, rs]) => ({
      key,
      trades: rs.length,
      winRate: winRateOf(rs),
      netR: round(sum(rs)),
      expectancy: round(sum(rs) / rs.length),
    }))
    .sort((a, b) => b.netR - a.netR)
}

export function distinctValues(trades: Trade[], pick: (t: Trade) => string[]): string[] {
  const counts = new Map<string, number>()
  for (const t of trades) for (const v of pick(t)) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v)
}
