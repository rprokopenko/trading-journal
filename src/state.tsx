import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, cloudEnabled } from './lib/supabase'
import { cloudRepo, demoRepo, resetDemo, type Repo } from './lib/repo'
import { translate, type Key, type Lang } from './lib/i18n'
import type { NumberedTrade, Strategy, Trade, TradeInput } from './lib/types'
import { moneyPerR, type StrategySettings } from './lib/money'
import { numberTrades } from './lib/stats'
import { rangeBounds, type Range } from './lib/period'
import type { ImportItem } from './lib/notion'
import { chunks, pool } from './lib/batch'
import { applyBackup, buildBackup, readBackup, type RestorePlan } from './lib/backup'

/* ---------------------------------------------------------------- prefs --- */

type Theme = 'dark' | 'light'
interface Prefs {
  lang: Lang
  setLang(l: Lang): void
  theme: Theme
  toggleTheme(): void
  t(key: Key, vars?: Record<string, string | number>): string
}
const PrefsCtx = createContext<Prefs>(null!)
export const usePrefs = () => useContext(PrefsCtx)

function initialLang(): Lang {
  const saved = localStorage.getItem('lang')
  if (saved === 'en' || saved === 'ru') return saved
  return navigator.language.toLowerCase().startsWith('ru') || navigator.language.toLowerCase().startsWith('uk') ? 'ru' : 'en'
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') === 'light' ? 'light' : 'dark'))

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])
  useEffect(() => {
    document.documentElement.lang = lang
    localStorage.setItem('lang', lang)
  }, [lang])

  const value = useMemo<Prefs>(
    () => ({
      lang,
      setLang: setLangState,
      theme,
      toggleTheme: () => setTheme((x) => (x === 'dark' ? 'light' : 'dark')),
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang, theme],
  )
  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>
}

/* ----------------------------------------------------------------- auth --- */

type Mode = 'loading' | 'signed-out' | 'cloud' | 'demo'
interface Auth {
  mode: Mode
  user: User | null
  signInWithGoogle(): Promise<void>
  enterDemo(): void
  signOut(): Promise<void>
}
const AuthCtx = createContext<Auth>(null!)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!cloudEnabled)
  const [demo, setDemo] = useState(() => sessionStorage.getItem('demo') === '1')

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setReady(true)
    })
    // Supabase re-checks the session when the tab regains focus and hands back a fresh
    // user object for the same person. Keep the old one then, or the journal reloads.
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      const next = session?.user ?? null
      setUser((prev) => (prev?.id === next?.id ? prev : next))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const value = useMemo<Auth>(() => {
    const mode: Mode = !ready ? 'loading' : user ? 'cloud' : demo ? 'demo' : 'signed-out'
    return {
      mode,
      user,
      async signInWithGoogle() {
        if (!supabase) return
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: `${window.location.origin}/app` },
        })
        if (error) throw error
      },
      enterDemo() {
        sessionStorage.setItem('demo', '1')
        setDemo(true)
      },
      async signOut() {
        sessionStorage.removeItem('demo')
        setDemo(false)
        if (supabase && user) await supabase.auth.signOut()
      },
    }
  }, [ready, user, demo])

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

/* -------------------------------------------------------------- journal --- */

export type { Range } from './lib/period'
export interface Filters {
  range: Range
  from: string | null // custom range only
  to: string | null
  symbol: string // '' = all
  direction: '' | 'long' | 'short'
}

export type TagField = 'setups' | 'move_types'

/** Trades are numbered within their own strategy, so a trade keeps its # whichever view is open. */
function numberPerStrategy(xs: Trade[]): NumberedTrade[] {
  const count = new Map<string, number>()
  return numberTrades(xs).map((t) => {
    const n = (count.get(t.strategy_id) ?? 0) + 1
    count.set(t.strategy_id, n)
    return { ...t, n }
  })
}

export const ALL = 'all'

interface Journal {
  repo: Repo
  strategies: Strategy[]
  /** A strategy id, or ALL. Everything below (trades, filtered, stats) is scoped to it. */
  strategyId: string
  setStrategyId(id: string): void
  /** Trade count per strategy id, across all of them. */
  strategyCounts: Record<string, number>
  addStrategy(name: string): Promise<Strategy>
  renameStrategy(id: string, name: string): Promise<void>
  removeStrategy(id: string): Promise<void>
  saveStrategySettings(id: string, settings: StrategySettings): Promise<void>
  /** The open strategy, or null in the "all strategies" view. */
  strategy: Strategy | null
  /** A trade's result in money, when its strategy has an account size and risk set. */
  moneyOf(t: Trade): number | null
  /** The currency every visible trade shares, or null if money can't be summed across them. */
  currency: string | null
  trades: NumberedTrade[] // every trade of the current strategy, numbered
  filtered: NumberedTrade[] // after global filters
  loading: boolean
  error: string | null
  filters: Filters
  setFilters(f: Filters): void
  save(input: TradeInput, id?: string): Promise<Trade>
  remove(trade: Trade): Promise<void>
  importMany(inputs: TradeInput[]): Promise<number>
  importItems(items: ImportItem[], onProgress?: (done: number, total: number) => void): Promise<number>
  removeAll(): Promise<void>
  /** Rename a setup / move type in every trade that has it (to = null deletes it everywhere). Returns trades changed. */
  retag(field: TagField, from: string, to: string | null): Promise<number>
  resetDemoData(): Promise<void>
  /** A zip of every strategy, trade and screenshot of the account. */
  exportBackup(onProgress?: (done: number, total: number) => void): Promise<Blob>
  /** Reads a backup and says what restoring it would add. */
  planRestore(file: Blob): Promise<RestorePlan>
  restore(plan: RestorePlan, onProgress?: (done: number, total: number) => void): Promise<number>
}
const JournalCtx = createContext<Journal>(null!)
export const useJournal = () => useContext(JournalCtx)

function inRange(t: Trade, f: Filters) {
  const [from, to] = rangeBounds(f.range, f.from, f.to)
  // Same rule as the charts and calendar: a trade belongs to the day it closed.
  const d = t.closed_at ?? t.opened_at ?? t.created_at.slice(0, 10)
  return (!from || d >= from) && (!to || d <= to)
}

export function JournalProvider({ children }: { children: ReactNode }) {
  const { mode, user } = useAuth()
  const userId = user?.id
  const repo = useMemo(() => (mode === 'cloud' && userId ? cloudRepo(userId) : demoRepo()), [mode, userId])
  const [raw, setRaw] = useState<Trade[]>([])
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const strategyKey = `strategy:${user?.id ?? 'demo'}`
  const [picked, setPicked] = useState<string>(() => localStorage.getItem(strategyKey) ?? ALL)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>({ range: 'all', from: null, to: null, symbol: '', direction: '' })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      let list = await repo.listStrategies()
      // Every account works inside at least one strategy.
      if (!list.length) {
        try {
          await repo.createStrategy('Main')
        } catch {
          /* created by a parallel load; read it back below */
        }
        list = await repo.listStrategies()
      }
      setStrategies(list)
      setRaw(await repo.list())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [repo])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => setPicked(localStorage.getItem(strategyKey) ?? ALL), [strategyKey])
  // A remembered strategy that no longer exists falls back to all of them; with a single strategy, "all" is that one.
  const strategyId =
    picked !== ALL && strategies.some((s) => s.id === picked) ? picked : strategies.length === 1 ? strategies[0].id : ALL
  const setStrategyId = useCallback(
    (id: string) => {
      setPicked(id)
      localStorage.setItem(strategyKey, id)
    },
    [strategyKey],
  )
  /** Where new and imported trades go: the open strategy, or the first one in the "all" view. */
  const targetStrategy = strategyId !== ALL ? strategyId : (strategies[0]?.id ?? '')
  const strategyCounts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const t of raw) c[t.strategy_id] = (c[t.strategy_id] ?? 0) + 1
    return c
  }, [raw])

  const numbered = useMemo(() => numberPerStrategy(raw), [raw])

  // Money: 1R in each strategy's currency; summable only when every strategy in view has it, in one currency.
  const perR = useMemo(() => new Map(strategies.map((s) => [s.id, moneyPerR(s.settings)])), [strategies])
  const moneyOf = useCallback(
    (t: Trade) => {
      const k = perR.get(t.strategy_id)
      return k && t.rr !== null && t.result !== 'missed' ? t.rr * k : null
    },
    [perR],
  )
  const currency = useMemo(() => {
    const inView = strategies.filter((s) => strategyId === ALL || s.id === strategyId)
    if (!inView.length || inView.some((s) => !perR.get(s.id))) return null
    const cs = new Set(inView.map((s) => s.settings.currency || '$'))
    return cs.size === 1 ? [...cs][0] : null
  }, [strategies, strategyId, perR])
  const trades = useMemo(() => (strategyId === ALL ? numbered : numbered.filter((t) => t.strategy_id === strategyId)), [numbered, strategyId])
  const filtered = useMemo(
    () =>
      trades.filter(
        (t) =>
          inRange(t, filters) &&
          (!filters.symbol || t.symbol === filters.symbol) &&
          (!filters.direction || t.direction === filters.direction),
      ),
    [trades, filters],
  )

  const value = useMemo<Journal>(
    () => ({
      repo,
      strategies,
      strategyId,
      setStrategyId,
      strategyCounts,
      async addStrategy(name) {
        const s = await repo.createStrategy(name)
        setStrategies((xs) => [...xs, s])
        setStrategyId(s.id)
        return s
      },
      async renameStrategy(id, name) {
        const s = await repo.renameStrategy(id, name)
        setStrategies((xs) => xs.map((x) => (x.id === id ? s : x)))
      },
      async saveStrategySettings(id, settings) {
        const s = await repo.saveStrategySettings(id, settings)
        setStrategies((xs) => xs.map((x) => (x.id === id ? s : x)))
      },
      strategy: strategies.find((s) => s.id === strategyId) ?? null,
      moneyOf,
      currency,
      async removeStrategy(id) {
        const gone = raw.filter((t) => t.strategy_id === id)
        await repo.removeStrategy(id)
        await repo.removeScreenshots(gone.flatMap((t) => t.screenshots)).catch(() => {})
        setRaw((xs) => xs.filter((x) => x.strategy_id !== id))
        setStrategies((xs) => xs.filter((x) => x.id !== id))
        if (strategyId === id) setStrategyId(ALL)
      },
      trades,
      filtered,
      loading,
      error,
      filters,
      setFilters,
      async save(input, id) {
        if (!input.strategy_id) input = { ...input, strategy_id: targetStrategy }
        const saved = id ? await repo.update(id, input) : await repo.create(input)
        setRaw((xs) => (id ? xs.map((x) => (x.id === id ? saved : x)) : [...xs, saved]))
        return saved
      },
      async remove(trade) {
        await repo.remove(trade.id)
        await repo.removeScreenshots(trade.screenshots).catch(() => {})
        setRaw((xs) => xs.filter((x) => x.id !== trade.id))
      },
      async importMany(inputs) {
        const created = await repo.createMany(inputs.map((input) => ({ ...input, strategy_id: targetStrategy })))
        setRaw((xs) => [...xs, ...created])
        return created.length
      },
      async importItems(items, onProgress) {
        const created: Trade[] = []
        try {
          // 20 trades at a time: their screenshots upload in parallel, then one insert saves them.
          for (const part of chunks(items, 20)) {
            const inputs = await pool(part, 4, async ({ input, images }) => {
              const uploaded = await pool(images, 3, (img) => repo.uploadScreenshot(img))
              return { ...input, strategy_id: targetStrategy, screenshots: [...input.screenshots, ...uploaded] }
            })
            created.push(...(await repo.createMany(inputs)))
            onProgress?.(created.length, items.length)
          }
        } finally {
          setRaw((xs) => [...xs, ...created])
        }
        return created.length
      },
      async removeAll() {
        // Only the open strategy's trades (all of them in the "all" view).
        await repo.removeMany(trades.map((t) => t.id))
        await repo.removeScreenshots(trades.flatMap((t) => t.screenshots)).catch(() => {})
        const gone = new Set(trades.map((t) => t.id))
        setRaw((xs) => xs.filter((x) => !gone.has(x.id)))
      },
      async retag(field, from, to) {
        const affected = trades.filter((t) => t[field].includes(from))
        const changed = await pool(affected, 6, (t) => {
          const next: string[] = []
          for (const v of t[field]) {
            const nv = v === from ? to : v
            if (nv && !next.some((x) => x.toLowerCase() === nv.toLowerCase())) next.push(nv)
          }
          return repo.update(t.id, { [field]: next })
        })
        const byId = new Map(changed.map((x) => [x.id, x]))
        setRaw((xs) => xs.map((x) => byId.get(x.id) ?? x))
        return changed.length
      },
      exportBackup: (onProgress) => buildBackup(repo, strategies, raw, onProgress),
      planRestore: (file) => readBackup(file, { strategies, trades: raw }),
      async restore(plan, onProgress) {
        const { trades: created, strategies: added } = await applyBackup(repo, plan, strategies, onProgress)
        setStrategies((xs) => [...xs, ...added])
        setRaw((xs) => [...xs, ...created])
        return created.length
      },
      async resetDemoData() {
        await resetDemo()
        await load()
      },
    }),
    [repo, raw, trades, filtered, loading, error, filters, load, strategies, strategyId, setStrategyId, strategyCounts, targetStrategy, moneyOf, currency],
  )

  return <JournalCtx.Provider value={value}>{children}</JournalCtx.Provider>
}
