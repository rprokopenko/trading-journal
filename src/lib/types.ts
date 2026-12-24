export type Direction = 'long' | 'short'
export type Result = 'take' | 'loss' | 'breakeven' | 'missed'

export const RESULTS: Result[] = ['take', 'loss', 'breakeven', 'missed']

/** Live trading and backtests share every feature, but never each other's trades. */
export type Space = 'live' | 'backtest'

export interface Strategy {
  id: string
  name: string
  kind: Space
  created_at: string
}

export interface Trade {
  id: string
  strategy_id: string
  symbol: string
  opened_at: string | null // YYYY-MM-DD
  closed_at: string | null
  direction: Direction | null // null = not recorded
  result: Result
  potential_rr: number | null
  rr: number | null
  move_types: string[]
  setups: string[]
  notes: string
  screenshots: string[] // storage paths (cloud) or blob keys (demo)
  created_at: string
}

export type TradeInput = Omit<Trade, 'id' | 'created_at'>

export function emptyTrade(partial: Partial<TradeInput> = {}): TradeInput {
  return {
    strategy_id: '',
    symbol: '',
    opened_at: new Date().toISOString().slice(0, 10),
    closed_at: null,
    direction: null,
    result: 'take',
    potential_rr: null,
    rr: null,
    move_types: [],
    setups: [],
    notes: '',
    screenshots: [],
    ...partial,
  }
}

/** A numbered trade: # is assigned chronologically by open date. */
export interface NumberedTrade extends Trade {
  n: number
}

/** Older records carried a separate comment and an "open" result; fold them into the current shape. */
export function migrateTrade(raw: Trade & { comment?: string | null; result: string }): Trade {
  const { comment, ...t } = raw
  const notes = [comment?.trim(), t.notes?.trim()].filter(Boolean).join('\n\n')
  let result = t.result as Result
  if (!RESULTS.includes(result)) result = t.rr === null ? 'missed' : t.rr > 0 ? 'take' : t.rr < 0 ? 'loss' : 'breakeven'
  return { ...t, notes, result }
}

/** Same limits as the `trades_limits` check in supabase/schema.sql, applied before saving so imports never trip it. */
export const LIMITS = { strategy: 60, symbol: 32, notes: 20000, setups: 30, setupLen: 80, moves: 10, moveLen: 40, screenshots: 30 } as const

const clampTags = (tags: string[] | undefined, count: number, len: number) =>
  tags?.map((t) => t.trim().slice(0, len)).filter(Boolean).slice(0, count)
const clampR = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? v : Math.max(-1000, Math.min(1000, v)))

export function clampInput<T extends Partial<TradeInput>>(input: T): T {
  const out = { ...input }
  if (out.symbol !== undefined) out.symbol = out.symbol.slice(0, LIMITS.symbol)
  if (out.notes !== undefined) out.notes = out.notes.slice(0, LIMITS.notes)
  if (out.setups) out.setups = clampTags(out.setups, LIMITS.setups, LIMITS.setupLen)
  if (out.move_types) out.move_types = clampTags(out.move_types, LIMITS.moves, LIMITS.moveLen)
  if (out.screenshots) out.screenshots = out.screenshots.slice(0, LIMITS.screenshots)
  if ('rr' in out) out.rr = clampR(out.rr)
  if ('potential_rr' in out) out.potential_rr = clampR(out.potential_rr)
  return out
}
