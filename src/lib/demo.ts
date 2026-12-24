import type { Result, Strategy, Trade } from './types'

// Deterministic sample journal for the public demo: same data on every visit.
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SETUPS: { name: string; edge: number; move: 'Trend' | 'Range' }[] = [
  { name: 'Range sweep entry', edge: 0.5, move: 'Range' },
  { name: '4H entry from D imbalance', edge: 0.44, move: 'Trend' },
  { name: 'Range re-entry', edge: 0.36, move: 'Range' },
  { name: '4H entry from W fractal', edge: 0.24, move: 'Trend' },
  { name: 'Breakout retest', edge: 0.38, move: 'Trend' },
]
const CONFLUENCE = ['DXY confirmation', 'Exit on DXY', 'London open', 'NY session']
const SYMBOLS = ['EURUSD', 'EURUSD', 'EURUSD', 'GBPUSD', 'GBPUSD', 'XAUUSD', 'US100']

const COMMENTS: Record<Result, string[]> = {
  take: ['Clean sweep of the range low, held to target.', 'Waited for the 4H close, worth it.', 'Partial at 1R, rest ran to TP.', ''],
  loss: ['Entered before confirmation.', 'News spike took the stop.', 'Right idea, stop too tight.', 'Against DXY — should have skipped.', ''],
  breakeven: ['Moved to BE after 1R, wicked out.', ''],
  missed: ['Limit missed by 2 pips.', 'Was away from the screen.', 'Hesitated, price left without me.'],
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

function buildSwingTrades(strategy_id: string): Trade[] {
  const r = rng(20260601)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const trades: Trade[] = []
  const day = new Date('2026-06-02T00:00:00Z')
  const end = new Date('2026-12-15T00:00:00Z')

  while (day < end) {
    day.setUTCDate(day.getUTCDate() + 1 + Math.floor(r() * 5))
    const wd = day.getUTCDay()
    if (wd === 0 || wd === 6) continue

    const setup = pick(SETUPS)
    const potential = Math.round((1.8 + r() * 4.5) * 10) / 10
    const roll = r()
    let result: Result
    if (roll < 0.08) result = 'missed'
    else if (roll < 0.14) result = 'breakeven'
    else result = r() < setup.edge ? 'take' : 'loss'

    const rr =
      result === 'take' ? Math.round(potential * (0.75 + r() * 0.25) * 100) / 100
      : result === 'loss' ? (r() < 0.12 ? -0.5 : -1)
      : result === 'breakeven' ? 0
      : null

    const tags = [setup.name]
    if (r() < 0.45) tags.push(pick(CONFLUENCE))
    if (result === 'loss' && r() < 0.3) tags.push('Mistake')

    const closed = new Date(day)
    closed.setUTCDate(closed.getUTCDate() + Math.floor(r() * 5))

    trades.push({
      id: crypto.randomUUID(),
      strategy_id,
      symbol: pick(SYMBOLS),
      opened_at: iso(day),
      closed_at: iso(closed),
      direction: r() < 0.5 ? 'long' : 'short',
      result,
      potential_rr: potential,
      rr,
      move_types: r() < 0.1 ? ['Range', 'Trend'] : [setup.move],
      setups: tags,
      notes: pick(COMMENTS[result]),
      screenshots: [],
      created_at: closed.toISOString(),
    })
  }

  return trades
}

/** A second, faster strategy: fixed 3R target, intraday indices. */
function buildIntradayTrades(strategy_id: string): Trade[] {
  const r = rng(20261003)
  const trades: Trade[] = []
  const day = new Date('2026-10-01T00:00:00Z')
  const end = new Date('2026-12-16T00:00:00Z')
  const notes: Record<Result, string[]> = {
    take: ['Clean London open, straight to 3R.', 'Held through the pullback.', ''],
    loss: ['Stop inside the opening wick.', 'Took it before the 9:00 candle closed.', ''],
    breakeven: ['Moved to BE at 1.5R, came back.', ''],
    missed: ['Spread too wide at the open, skipped.'],
  }
  while (day < end) {
    day.setUTCDate(day.getUTCDate() + 1 + Math.floor(r() * 3))
    const wd = day.getUTCDay()
    if (wd === 0 || wd === 6) continue
    const roll = r()
    const result: Result = roll < 0.05 ? 'missed' : roll < 0.2 ? 'breakeven' : roll < 0.52 ? 'take' : 'loss'
    trades.push({
      id: crypto.randomUUID(),
      strategy_id,
      symbol: r() < 0.6 ? 'GER40' : 'US100',
      opened_at: iso(day),
      closed_at: iso(day),
      direction: r() < 0.5 ? 'long' : 'short',
      result,
      potential_rr: 3,
      rr: result === 'take' ? 3 : result === 'loss' ? -1 : result === 'breakeven' ? 0 : null,
      move_types: [r() < 0.6 ? 'Trend' : 'Range'],
      setups: [r() < 0.5 ? 'Opening range break' : '3m FVG entry'],
      notes: notes[result][Math.floor(r() * notes[result].length)],
      screenshots: [],
      created_at: day.toISOString(),
    })
  }
  return trades
}

/** Six years of the swing strategy, with an edge that differs from year to year. */
const YEAR_EDGE: Record<number, number> = { 2020: 0.3, 2021: 0.44, 2022: 0.33, 2023: 0.24, 2024: 0.4, 2025: 0.35 }

function buildBacktestTrades(strategy_id: string): Trade[] {
  const r = rng(20200106)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const trades: Trade[] = []
  const day = new Date('2020-01-01T00:00:00Z')
  while (true) {
    day.setUTCDate(day.getUTCDate() + 3 + Math.floor(r() * 10))
    if (day >= new Date('2025-12-22T00:00:00Z')) break
    const wd = day.getUTCDay()
    if (wd === 0 || wd === 6) continue
    const setup = pick(SETUPS)
    const potential = Math.round((1.8 + r() * 3.2) * 10) / 10
    const edge = YEAR_EDGE[day.getUTCFullYear()] + (setup.edge - 0.38) * 0.6
    const result: Result = r() < 0.06 ? 'breakeven' : r() < edge ? 'take' : 'loss'
    const closed = new Date(day)
    closed.setUTCDate(closed.getUTCDate() + Math.floor(r() * 5))
    trades.push({
      id: crypto.randomUUID(),
      strategy_id,
      symbol: pick(SYMBOLS),
      opened_at: iso(day),
      closed_at: iso(closed),
      direction: r() < 0.5 ? 'long' : 'short',
      result,
      potential_rr: potential,
      rr: result === 'take' ? potential : result === 'loss' ? -1 : 0,
      move_types: [setup.move],
      setups: r() < 0.4 ? [setup.name, pick(CONFLUENCE)] : [setup.name],
      notes: '',
      screenshots: [],
      created_at: closed.toISOString(),
    })
  }
  return trades
}

/** Sample backtests: one strategy, and the same entries with the stop moved to breakeven at 1R. */
export function buildDemoBacktests(): { strategies: Strategy[]; trades: Trade[] } {
  const strategies: Strategy[] = [
    { id: crypto.randomUUID(), name: 'Swing 4H', kind: 'backtest', created_at: '2026-06-01T00:00:02.000Z' },
    { id: crypto.randomUUID(), name: 'Swing 4H, BE at 1R', kind: 'backtest', created_at: '2026-06-01T00:00:03.000Z' },
  ]
  const base = buildBacktestTrades(strategies[0].id)
  const r = rng(77)
  const moved = base.map((t): Trade => {
    const toBe = r() < (t.result === 'loss' ? 0.26 : t.result === 'take' ? 0.18 : 0)
    return { ...t, id: crypto.randomUUID(), strategy_id: strategies[1].id, ...(toBe ? { result: 'breakeven' as const, rr: 0 } : {}) }
  })
  return { strategies, trades: [...base, ...moved] }
}

export function buildDemo(): { strategies: Strategy[]; trades: Trade[] } {
  const created_at = '2026-06-01T00:00:00.000Z'
  const strategies: Strategy[] = [
    { id: crypto.randomUUID(), name: 'Swing 4H', kind: 'live', created_at },
    { id: crypto.randomUUID(), name: 'Intraday 3m', kind: 'live', created_at: '2026-06-01T00:00:01.000Z' },
  ]
  const trades = [...buildSwingTrades(strategies[0].id), ...buildIntradayTrades(strategies[1].id)]
  const backtests = buildDemoBacktests()
  return {
    strategies: [...strategies, ...backtests.strategies],
    trades: [...shiftTrades(trades, demoShiftDays()), ...backtests.trades],
  }
}

/* Dates: the data is generated on fixed dates, then moved forward in whole weeks
   so the newest trade is always recent and weekdays stay weekdays. */
const GENERATED_UNTIL = Date.UTC(2026, 11, 17)
const DAY = 86_400_000

/** Days to add to the generated dates so they end this week. */
export function demoShiftDays(now = Date.now()): number {
  return Math.floor((now - GENERATED_UNTIL) / (7 * DAY)) * 7
}

const shiftDate = (d: string | null, days: number) => (d ? new Date(Date.parse(d) + days * DAY).toISOString().slice(0, d.length > 10 ? undefined : 10) : d)

/** Moves every date of a demo journal by `days`. */
export function shiftTrades(trades: Trade[], days: number): Trade[] {
  if (!days) return trades
  return trades.map((t) => ({
    ...t,
    opened_at: shiftDate(t.opened_at, days),
    closed_at: shiftDate(t.closed_at, days),
    created_at: shiftDate(t.created_at, days)!,
  }))
}
