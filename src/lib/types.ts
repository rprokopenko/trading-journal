export type Direction = 'long' | 'short'
export type Result = 'take' | 'loss' | 'breakeven' | 'missed'

export const RESULTS: Result[] = ['take', 'loss', 'breakeven', 'missed']

export interface Trade {
  id: string
  symbol: string
  opened_at: string | null // YYYY-MM-DD
  closed_at: string | null
  direction: Direction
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
    symbol: '',
    opened_at: new Date().toISOString().slice(0, 10),
    closed_at: null,
    direction: 'long',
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
