import type { Trade } from './types'

/** Prop-firm style challenge rules. Percentages are of the starting balance. */
export interface ChallengeRules {
  enabled: boolean
  targetPct: number // profit target, e.g. 10
  dailyLossPct: number // max loss in one day, e.g. 5
  maxLossPct: number // max loss overall, e.g. 10
  start: string | null // YYYY-MM-DD; trades before it don't count
  minDays: number | null // minimum trading days, if the firm has one
}

export interface StrategySettings {
  account?: number | null // starting balance
  riskPct?: number | null // % of the starting balance risked per 1R
  currency?: string // shown before amounts, "$" by default
  challenge?: ChallengeRules | null
}

export const DEFAULT_CHALLENGE: ChallengeRules = { enabled: true, targetPct: 10, dailyLossPct: 5, maxLossPct: 10, start: null, minDays: null }

/**
 * Money per 1R. Risk is a fixed share of the starting balance (how prop firms
 * and most fixed-fractional traders size), so 1R is the same amount on every trade.
 */
export function moneyPerR(s: StrategySettings | undefined): number | null {
  if (!s?.account || !s.riskPct || s.account <= 0 || s.riskPct <= 0) return null
  return (s.account * s.riskPct) / 100
}

const MINUS = '\u2212'

export function fmtMoney(v: number | null | undefined, currency = '$', opts: { sign?: boolean } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—'
  const { sign = true } = opts
  const abs = Math.abs(v)
  const body = abs.toLocaleString('en-US', { maximumFractionDigits: abs >= 1000 ? 0 : 2, minimumFractionDigits: 0 }).replace(/,/g, '\u2009')
  const prefix = v < 0 ? MINUS : v > 0 && sign ? '+' : ''
  return `${prefix}${currency}${body}`
}

const dayOf = (t: Trade) => t.closed_at ?? t.opened_at ?? t.created_at.slice(0, 10)

export interface ChallengeState {
  status: 'running' | 'passed' | 'failed'
  failReason: 'daily' | 'max' | null
  failedOn: string | null
  balance: number
  profit: number
  target: number
  progress: number // 0..1 of the profit target
  /** Lowest the balance may go, and how far it is from there now. */
  floor: number
  roomToFloor: number
  dailyLimit: number
  today: { date: string; pnl: number; room: number }
  worstDay: { date: string; pnl: number } | null
  tradingDays: number
  minDays: number | null
}

/**
 * Replays closed trades in date order from the start date. Only closed results
 * are known here, so floating losses inside a day are not; the real limits are
 * judged by the firm on equity, which can be stricter.
 */
export function challengeState(trades: Trade[], s: StrategySettings, todayIso: string): ChallengeState | null {
  const rules = s.challenge
  const perR = moneyPerR(s)
  if (!rules?.enabled || !perR || !s.account) return null
  const start = s.account
  const relevant = trades
    .filter((t) => t.result !== 'missed' && t.rr !== null && (!rules.start || dayOf(t) >= rules.start))
    .sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.created_at.localeCompare(b.created_at))

  const target = (start * rules.targetPct) / 100
  const dailyLimit = (start * rules.dailyLossPct) / 100
  const floor = start - (start * rules.maxLossPct) / 100

  const byDay = new Map<string, number>()
  let balance = start
  let failReason: ChallengeState['failReason'] = null
  let failedOn: string | null = null
  let passedOn: string | null = null
  for (const t of relevant) {
    const pnl = (t.rr as number) * perR
    const d = dayOf(t)
    byDay.set(d, (byDay.get(d) ?? 0) + pnl)
    balance += pnl
    if (!failReason) {
      if ((byDay.get(d) ?? 0) <= -dailyLimit) (failReason = 'daily'), (failedOn = d)
      else if (balance <= floor) (failReason = 'max'), (failedOn = d)
      else if (!passedOn && balance - start >= target && (!rules.minDays || byDay.size >= rules.minDays)) passedOn = d
    }
  }

  let worstDay: ChallengeState['worstDay'] = null
  for (const [date, pnl] of byDay) if (pnl < 0 && (!worstDay || pnl < worstDay.pnl)) worstDay = { date, pnl }
  const todayPnl = byDay.get(todayIso) ?? 0
  const profit = balance - start

  return {
    status: failReason ? 'failed' : passedOn ? 'passed' : 'running',
    failReason,
    failedOn,
    balance,
    profit,
    target,
    progress: Math.max(0, Math.min(1, profit / target)),
    floor,
    roomToFloor: balance - floor,
    dailyLimit,
    today: { date: todayIso, pnl: todayPnl, room: dailyLimit + Math.min(0, todayPnl) },
    worstDay,
    tradingDays: byDay.size,
    minDays: rules.minDays,
  }
}
