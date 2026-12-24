import { strToU8, strFromU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { Repo } from './repo'
import type { Strategy, Trade, TradeInput } from './types'
import { migrateTrade } from './types'
import { pool } from './batch'

/**
 * A backup is a zip: data.json with every strategy and trade, plus the screenshot
 * files under screenshots/. data.json refers to screenshots by their zip path.
 */
const VERSION = 1

interface BackupFile {
  app: 'ledger'
  version: number
  exported_at: string
  strategies: Strategy[]
  trades: Trade[]
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

export async function buildBackup(
  repo: Repo,
  strategies: Strategy[],
  trades: Trade[],
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const files: Zippable = {}
  const paths = trades.flatMap((t) => t.screenshots)
  const zipPath = new Map<string, string>()
  let done = 0
  await pool(paths, 4, async (p, i) => {
    try {
      const blob = await repo.readScreenshot(p)
      const name = `screenshots/${String(i + 1).padStart(5, '0')}.${EXT[blob.type] ?? p.split('.').pop() ?? 'png'}`
      // level 0: images are already compressed, zipping them again only costs time.
      files[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
      zipPath.set(p, name)
    } catch {
      /* a screenshot that can't be read is left out rather than failing the backup */
    }
    onProgress?.(++done, paths.length)
  })
  const data: BackupFile = {
    app: 'ledger',
    version: VERSION,
    exported_at: new Date().toISOString(),
    strategies,
    trades: trades.map((t) => ({ ...t, screenshots: t.screenshots.map((p) => zipPath.get(p)).filter((x): x is string => !!x) })),
  }
  files['data.json'] = strToU8(JSON.stringify(data, null, 2))
  const zipped = zipSync(files)
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' })
}

/** Strategies match by kind and name; backups made before backtesting hold live ones only. */
const strategyKey = (s: Pick<Strategy, 'name'> & { kind?: Strategy['kind'] }) => `${s.kind ?? 'live'}:${s.name.toLowerCase()}`

/** Same trade, judged by what the trader sees; used to skip duplicates on restore. */
const signature = (strategy: string, t: Pick<Trade, 'symbol' | 'opened_at' | 'closed_at' | 'result' | 'rr' | 'notes'>) =>
  [strategy, t.symbol, t.opened_at, t.closed_at, t.result, t.rr, t.notes.trim()].join('|')

export interface RestorePlan {
  /** Strategies from the backup that don't exist yet (matched by name). */
  newStrategies: string[]
  /** Trades to create, with backup strategy ids and zip screenshot paths. */
  trades: Trade[]
  skipped: number
  strategies: Strategy[]
  files: Record<string, Uint8Array>
}

export async function readBackup(file: Blob, existing: { strategies: Strategy[]; trades: Trade[] }): Promise<RestorePlan> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  if (!files['data.json']) throw new Error('Not a Ledger backup: data.json is missing.')
  const data = JSON.parse(strFromU8(files['data.json'])) as BackupFile
  if (data.app !== 'ledger' || !Array.isArray(data.trades) || !Array.isArray(data.strategies)) throw new Error('Not a Ledger backup.')
  if (data.version > VERSION) throw new Error('This backup was made by a newer version of Ledger.')

  const keyOfExisting = new Map(existing.strategies.map((s) => [s.id, strategyKey(s)]))
  const have = new Set(existing.trades.map((t) => signature(keyOfExisting.get(t.strategy_id) ?? '', t)))
  const keyInBackup = new Map(data.strategies.map((s) => [s.id, strategyKey(s)]))
  const known = new Set(existing.strategies.map(strategyKey))

  const trades: Trade[] = []
  let skipped = 0
  for (const raw of data.trades) {
    const t = migrateTrade(raw)
    if (have.has(signature(keyInBackup.get(t.strategy_id) ?? '', t))) skipped++
    else trades.push(t)
  }
  const used = new Set(trades.map((t) => t.strategy_id))
  const newStrategies = data.strategies.filter((s) => used.has(s.id) && !known.has(strategyKey(s))).map((s) => s.name)
  return { newStrategies, trades, skipped, strategies: data.strategies, files }
}

/** Uploads screenshots and creates the planned trades, mapping strategies by name. */
export async function applyBackup(
  repo: Repo,
  plan: RestorePlan,
  existing: Strategy[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ trades: Trade[]; strategies: Strategy[] }> {
  const byName = new Map(existing.map((s) => [strategyKey(s), s]))
  const created: Strategy[] = []
  const idMap = new Map<string, string>()
  for (const s of plan.strategies) {
    if (!plan.trades.some((t) => t.strategy_id === s.id)) continue
    let target = byName.get(strategyKey(s))
    if (!target) {
      target = await repo.createStrategy(s.name, s.kind ?? 'live')
      byName.set(strategyKey(s), target)
      created.push(target)
    }
    idMap.set(s.id, target.id)
  }

  let done = 0
  const inputs = await pool(plan.trades, 4, async (t): Promise<TradeInput> => {
    const screenshots: string[] = []
    for (const p of t.screenshots) {
      const bytes = plan.files[p]
      if (!bytes) continue
      const type = MIME[p.split('.').pop()?.toLowerCase() ?? ''] ?? 'image/png'
      screenshots.push(await repo.uploadScreenshot(new Blob([bytes.slice().buffer as ArrayBuffer], { type })))
    }
    onProgress?.(++done, plan.trades.length)
    const { id: _id, created_at: _c, ...input } = t
    return { ...input, strategy_id: idMap.get(t.strategy_id) ?? '', screenshots }
  })
  const trades = await repo.createMany(inputs.filter((i) => i.strategy_id))
  return { trades, strategies: created }
}
