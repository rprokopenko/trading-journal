import { createStore, get, set, del, keys } from 'idb-keyval'
import { supabase } from './supabase'
import type { StrategySettings } from './money'
import { clampInput, migrateTrade, type Strategy, type Trade, type TradeInput } from './types'
import { buildDemo, demoShiftDays, shiftTrades } from './demo'
import { compressImage } from './image'
import { chunks } from './batch'

/** Storage-agnostic access to a user's journal. */
export interface Repo {
  kind: 'cloud' | 'demo'
  list(): Promise<Trade[]>
  create(input: TradeInput): Promise<Trade>
  /** Many trades in as few requests as possible. */
  createMany(inputs: TradeInput[]): Promise<Trade[]>
  update(id: string, patch: Partial<TradeInput>): Promise<Trade>
  remove(id: string): Promise<void>
  removeMany(ids: string[]): Promise<void>
  uploadScreenshot(file: Blob): Promise<string>
  screenshotUrls(paths: string[]): Promise<Record<string, string>>
  /** The stored file itself, for backups. */
  readScreenshot(path: string): Promise<Blob>
  removeScreenshots(paths: string[]): Promise<void>
  listStrategies(): Promise<Strategy[]>
  createStrategy(name: string): Promise<Strategy>
  renameStrategy(id: string, name: string): Promise<Strategy>
  saveStrategySettings(id: string, settings: StrategySettings): Promise<Strategy>
  /** Deletes the strategy and every trade in it. */
  removeStrategy(id: string): Promise<void>
}

const uid = () => crypto.randomUUID()
const STRATEGY_COLUMNS = 'id,name,settings,created_at'
const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, 60)
const extOf = (file: Blob) => (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')

/* ---------------------------------------------------------------- cloud --- */

const COLUMNS =
  'id,strategy_id,symbol,opened_at,closed_at,direction,result,potential_rr,rr,move_types,setups,notes,screenshots,created_at'

function normalize(row: Record<string, unknown>): Trade {
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
  return migrateTrade({ ...(row as unknown as Trade), potential_rr: num(row.potential_rr), rr: num(row.rr) })
}

export function cloudRepo(userId: string): Repo {
  const db = supabase!
  const urlCache = new Map<string, { url: string; exp: number }>()
  return {
    kind: 'cloud',
    async list() {
      const { data, error } = await db.from('trades').select(COLUMNS).order('opened_at', { ascending: true })
      if (error) throw error
      return (data ?? []).map(normalize)
    },
    async create(input) {
      const { data, error } = await db.from('trades').insert(clampInput(input)).select(COLUMNS).single()
      if (error) throw error
      return normalize(data)
    },
    async createMany(inputs) {
      const out: Trade[] = []
      for (const part of chunks(inputs, 200)) {
        const { data, error } = await db.from('trades').insert(part.map(clampInput)).select(COLUMNS)
        if (error) throw error
        out.push(...(data ?? []).map(normalize))
      }
      return out
    },
    async removeMany(ids) {
      for (const part of chunks(ids, 200)) {
        const { error } = await db.from('trades').delete().in('id', part)
        if (error) throw error
      }
    },
    async update(id, patch) {
      const { data, error } = await db.from('trades').update(clampInput(patch)).eq('id', id).select(COLUMNS).single()
      if (error) throw error
      return normalize(data)
    },
    async remove(id) {
      const { error } = await db.from('trades').delete().eq('id', id)
      if (error) throw error
    },
    async uploadScreenshot(original) {
      const file = await compressImage(original)
      const path = `${userId}/${uid()}.${extOf(file)}`
      const { error } = await db.storage.from('screenshots').upload(path, file, { contentType: file.type, upsert: false })
      if (error) throw error
      return path
    },
    async readScreenshot(path) {
      const { data, error } = await db.storage.from('screenshots').download(path)
      if (error) throw error
      return data
    },
    async screenshotUrls(paths) {
      const now = Date.now()
      const out: Record<string, string> = {}
      const missing = paths.filter((p) => {
        const hit = urlCache.get(p)
        if (hit && hit.exp > now) out[p] = hit.url
        return !out[p]
      })
      if (missing.length) {
        const { data, error } = await db.storage.from('screenshots').createSignedUrls(missing, 3600)
        if (error) throw error
        for (const item of data ?? []) {
          if (item.path && item.signedUrl) {
            out[item.path] = item.signedUrl
            urlCache.set(item.path, { url: item.signedUrl, exp: now + 50 * 60_000 })
          }
        }
      }
      return out
    },
    async removeScreenshots(paths) {
      for (const part of chunks(paths, 100)) await db.storage.from('screenshots').remove(part)
      paths.forEach((p) => urlCache.delete(p))
    },
    async listStrategies() {
      const { data, error } = await db.from('strategies').select(STRATEGY_COLUMNS).order('created_at')
      if (error) throw error
      return data ?? []
    },
    async createStrategy(name) {
      const { data, error } = await db.from('strategies').insert({ name: cleanName(name) }).select(STRATEGY_COLUMNS).single()
      if (error) throw error
      return data
    },
    async renameStrategy(id, name) {
      const { data, error } = await db.from('strategies').update({ name: cleanName(name) }).eq('id', id).select(STRATEGY_COLUMNS).single()
      if (error) throw error
      return data
    },
    async saveStrategySettings(id, settings) {
      const { data, error } = await db.from('strategies').update({ settings }).eq('id', id).select(STRATEGY_COLUMNS).single()
      if (error) throw error
      return data
    },
    async removeStrategy(id) {
      // Trades go with it (on delete cascade in the schema).
      const { error } = await db.from('strategies').delete().eq('id', id)
      if (error) throw error
    },
  }
}

/* ----------------------------------------------------------------- demo --- */
// Lives entirely in this browser (IndexedDB). Nothing leaves the device.

const store = createStore('ledger-demo', 'kv')
const TRADES_KEY = 'trades'
const STRATEGIES_KEY = 'strategies'
const SHIFT_KEY = 'shiftDays' // how far the stored demo dates were already moved
const blobUrls = new Map<string, string>()

async function readStrategies(): Promise<Strategy[]> {
  await readAll()
  const list = (await get<Strategy[]>(STRATEGIES_KEY, store)) ?? []
  return list.map((s) => ({ ...s, settings: s.settings ?? {} }))
}

async function readAll(): Promise<Trade[]> {
  let trades = await get<Trade[]>(TRADES_KEY, store)
  let strategies = await get<Strategy[]>(STRATEGIES_KEY, store)
  if (!trades) {
    const demo = buildDemo()
    ;({ trades, strategies } = demo)
    await set(TRADES_KEY, trades, store)
    await set(STRATEGIES_KEY, strategies, store)
    await set(SHIFT_KEY, demoShiftDays(), store)
  }
  // A demo saved weeks ago moves forward with the calendar, keeping the visitor's edits.
  const want = demoShiftDays()
  const had = (await get<number>(SHIFT_KEY, store)) ?? 0
  if (want !== had) {
    trades = shiftTrades(trades, want - had)
    await set(TRADES_KEY, trades, store)
    // The challenge start date moves with the trades.
    strategies = strategies?.map((s) => {
      const c = s.settings?.challenge
      return c?.start ? { ...s, settings: { ...s.settings, challenge: { ...c, start: shiftTrades([{ opened_at: c.start } as Trade], want - had)[0].opened_at } } } : s
    })
    await set(STRATEGIES_KEY, strategies, store)
    await set(SHIFT_KEY, want, store)
  }
  // Demo data saved before strategies existed: put it all into one.
  if (!strategies?.length) {
    strategies = [{ id: uid(), name: 'Main', settings: {}, created_at: new Date().toISOString() }]
    await set(STRATEGIES_KEY, strategies, store)
  }
  const fallback = strategies[0].id
  if (trades.some((t) => !t.strategy_id)) {
    trades = trades.map((t) => (t.strategy_id ? t : { ...t, strategy_id: fallback }))
    await set(TRADES_KEY, trades, store)
  }
  return trades.map(migrateTrade)
}

export async function resetDemo() {
  for (const k of await keys(store)) await del(k, store)
  blobUrls.forEach((u) => URL.revokeObjectURL(u))
  blobUrls.clear()
}

export function demoRepo(): Repo {
  return {
    kind: 'demo',
    list: readAll,
    async create(input) {
      const trades = await readAll()
      const trade: Trade = { ...clampInput(input), id: uid(), created_at: new Date().toISOString() }
      await set(TRADES_KEY, [...trades, trade], store)
      return trade
    },
    async createMany(inputs) {
      const trades = await readAll()
      const now = new Date().toISOString()
      const created = inputs.map((input): Trade => ({ ...clampInput(input), id: uid(), created_at: now }))
      await set(TRADES_KEY, [...trades, ...created], store)
      return created
    },
    async removeMany(ids) {
      const gone = new Set(ids)
      const trades = await readAll()
      await set(TRADES_KEY, trades.filter((t) => !gone.has(t.id)), store)
    },
    async update(id, patch) {
      const trades = await readAll()
      let updated: Trade | undefined
      const next = trades.map((t) => (t.id === id ? (updated = { ...t, ...clampInput(patch) }) : t))
      if (!updated) throw new Error('Trade not found')
      await set(TRADES_KEY, next, store)
      return updated
    },
    async remove(id) {
      const trades = await readAll()
      await set(TRADES_KEY, trades.filter((t) => t.id !== id), store)
    },
    async uploadScreenshot(original) {
      const file = await compressImage(original)
      const key = `img:${uid()}.${extOf(file)}`
      await set(key, file, store)
      return key
    },
    async readScreenshot(path) {
      const blob = await get<Blob>(path, store)
      if (!blob) throw new Error('Screenshot not found')
      return blob
    },
    async screenshotUrls(paths) {
      const out: Record<string, string> = {}
      for (const p of paths) {
        let url = blobUrls.get(p)
        if (!url) {
          const blob = await get<Blob>(p, store)
          if (!blob) continue
          url = URL.createObjectURL(blob)
          blobUrls.set(p, url)
        }
        out[p] = url
      }
      return out
    },
    async removeScreenshots(paths) {
      for (const p of paths) {
        await del(p, store)
        const u = blobUrls.get(p)
        if (u) URL.revokeObjectURL(u)
        blobUrls.delete(p)
      }
    },
    listStrategies: readStrategies,
    async createStrategy(name) {
      const strategies = await readStrategies()
      const s: Strategy = { id: uid(), name: cleanName(name), settings: {}, created_at: new Date().toISOString() }
      await set(STRATEGIES_KEY, [...strategies, s], store)
      return s
    },
    async renameStrategy(id, name) {
      const strategies = await readStrategies()
      const next = strategies.map((s) => (s.id === id ? { ...s, name: cleanName(name) } : s))
      await set(STRATEGIES_KEY, next, store)
      return next.find((s) => s.id === id)!
    },
    async saveStrategySettings(id, settings) {
      const strategies = await readStrategies()
      const next = strategies.map((s) => (s.id === id ? { ...s, settings } : s))
      await set(STRATEGIES_KEY, next, store)
      return next.find((s) => s.id === id)!
    },
    async removeStrategy(id) {
      const [strategies, trades] = [await readStrategies(), await readAll()]
      await set(STRATEGIES_KEY, strategies.filter((s) => s.id !== id), store)
      await set(TRADES_KEY, trades.filter((t) => t.strategy_id !== id), store)
    },
  }
}
