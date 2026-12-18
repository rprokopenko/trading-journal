import Papa from 'papaparse'
import type { Direction, NumberedTrade, Result, TradeInput } from './types'
import { emptyTrade } from './types'

const HEADERS = ['#', 'Strategy', 'Symbol', 'Opened', 'Closed', 'Direction', 'Result', 'Planned R', 'R', 'Move type', 'Setups', 'Notes']

export function toCsv(trades: NumberedTrade[], strategyName: (id: string) => string) {
  const rows = trades.map((t) => [
    t.n,
    strategyName(t.strategy_id),
    t.symbol,
    t.opened_at ?? '',
    t.closed_at ?? '',
    t.direction ?? '',
    t.result,
    t.potential_rr ?? '',
    t.rr ?? '',
    t.move_types.join(', '),
    t.setups.join(', '),
    t.notes,
  ])
  // escapeFormulae: text such as "=HYPERLINK(...)" in notes must not run as a formula when opened in Excel.
  return Papa.unparse({ fields: HEADERS, data: rows }, { escapeFormulae: true })
}

// Header aliases so a Notion export (or any reasonable spreadsheet) imports as-is.
const ALIASES: Record<keyof TradeInput | 'skip', string[]> = {
  symbol: ['symbol', 'ticker', 'pair', 'instrument', 'инструмент'],
  opened_at: ['opened', 'open', 'open date', 'entry date', 'date', 'открыта', 'дата'],
  closed_at: ['closed', 'close', 'close date', 'exit date', 'закрыта'],
  direction: ['direction', 'direct', 'dir', 'side', 'направление'],
  result: ['result', 'outcome', 'status', 'результат'],
  potential_rr: ['planned r', 'potential', 'potential rr', 'potential r', 'plan r', 'target rr', 'план r'],
  rr: ['r', 'rr', 'r multiple', 'realised r', 'realized r', 'pnl r'],
  move_types: ['move type', 'move', 'market type', 'тип движения'],
  setups: ['setups', 'setup', 'select', 'tags', 'сетапы'],
  notes: ['notes', 'заметки', 'comment', 'комментарий'],
  screenshots: [],
  // Imports land in the strategy that is open, whatever the file says.
  strategy_id: [],
  skip: ['strategy', 'стратегия'],
}

function parseDate(v: string): string | null {
  const s = v.trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const dmy = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  const d = new Date(s.replace(/\s*→.*$/, '').replace(/\s+\d{1,2}:\d{2}.*$/, ''))
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseNum(v: string): number | null {
  const s = v.trim().replace(',', '.').replace('\u2212', '-').replace(/r$/i, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean)

function parseResult(v: string, rr: number | null): Result {
  const s = v.toLowerCase()
  if (s.includes('miss')) return 'missed'
  if (s.includes('take') || s.includes('win') || s.includes('тейк')) return 'take'
  if (s.includes('loss') || s.includes('stop') || s.includes('стоп')) return 'loss'
  if (s.includes('be') || s.includes('break') || s.includes('безуб')) return 'breakeven'
  if (rr === null) return 'missed'
  return rr > 0 ? 'take' : rr < 0 ? 'loss' : 'breakeven'
}

export function parseCsv(text: string): Record<string, string>[] {
  const { data } = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true })
  return data
}

/** Maps loosely-named records (CSV rows, Notion page properties) to trades. Empty rows become null. */
export function recordToTrade(row: Record<string, string>): TradeInput | null {
  const headers = Object.keys(row)
  const col = (field: keyof TradeInput) => headers.find((h) => ALIASES[field].includes(h.trim().toLowerCase()))
  const notesOf = (r: Record<string, string>) =>
    headers.filter((h) => ALIASES.notes.includes(h.trim().toLowerCase())).map((h) => (r[h] ?? '').trim()).filter(Boolean).join('\n\n')
  const g = (field: keyof TradeInput) => {
    const h = col(field)
    return h ? (row[h] ?? '') : ''
  }
  const rr = parseNum(g('rr'))
  const dir = g('direction').toLowerCase()
  const result = parseResult(g('result'), rr)
  const trade = emptyTrade({
    symbol: g('symbol').trim().toUpperCase(),
    opened_at: parseDate(g('opened_at')),
    closed_at: parseDate(g('closed_at')),
    // An empty or unknown cell stays empty rather than defaulting to long.
    direction: (dir.startsWith('s') || dir.includes('шорт') ? 'short' : dir.startsWith('l') || dir.includes('лонг') ? 'long' : null) as Direction | null,
    result,
    potential_rr: parseNum(g('potential_rr')),
    rr: result === 'missed' ? null : rr,
    move_types: list(g('move_types')),
    setups: list(g('setups')),
    notes: notesOf(row),
  })
  return trade.symbol || trade.opened_at ? trade : null
}

export function fromCsv(text: string): TradeInput[] {
  return parseCsv(text)
    .map(recordToTrade)
    .filter((t): t is TradeInput => t !== null)
}
