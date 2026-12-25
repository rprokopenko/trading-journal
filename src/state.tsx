import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { supabase, cloudEnabled } from './lib/supabase'
import { cloudRepo, demoRepo, resetDemo, type Repo } from './lib/repo'
import { translate, type Key, type Lang } from './lib/i18n'
import type { NumberedTrade, Space, Strategy, Trade, TradeInput } from './lib/types'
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
    // The demo goes first: someone signed in without access can still try it.
    const mode: Mode = !ready ? 'loading' : demo ? 'demo' : user ? 'cloud' : 'signed-out'
    return {
      mode,
      user: mode === 'demo' ? null : user,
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
        // Leaving the demo returns a signed-in visitor to their account.
        if (!demo && supabase && user) await supabase.auth.signOut()
      },
    }
  }, [ready, user, demo])

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

/* --------------------------------------------------------------- access --- */

/** Full access is given by the owner; the database enforces it, this only reflects it. */
type AccessStatus = 'loading' | 'active' | 'expired' | 'none' | 'error'
interface Access {
  status: AccessStatus
  /** When access ends or ended (ISO), null when it has no end. */
  until: string | null
  error: string | null
  refresh(): Promise<void>
}
const AccessCtx = createContext<Access>(null!)
export const useAccess = () => useContext(AccessCtx)

export function AccessProvider({ children }: { children: ReactNode }) {
  const { mode, user } = useAuth()
  const userId = user?.id
  const [state, setState] = useState<Omit<Access, 'refresh'>>({ status: 'loading', until: null, error: null })
  const refresh = useCallback(async () => {
    if (mode !== 'cloud' || !userId || !supabase) return
    const { data, error } = await supabase.rpc('my_access').single<{ state: 'active' | 'expired' | 'none'; until: string | null }>()
    setState(error ? { status: 'error', until: null, error: error.message } : { status: data.state, until: data.until, error: null })
  }, [mode, userId])
  useEffect(() => {
    setState({ status: 'loading', until: null, error: null })
    refresh()
  }, [refresh])
  const value = useMemo<Access>(() => (mode === 'demo' ? { status: 'active', until: null, error: null, refresh } : { ...state, refresh }), [mode, state, refresh])
  return <AccessCtx.Provider value={value}>{children}</AccessCtx.Provider>
}

/** Once access ends, reading, exporting and deleting still work; anything that writes explains why it can't. */
function withoutWrites(repo: Repo, message: () => string): Repo {
  const refuse = () => Promise.reject(new Error(message()))
  return { ...repo, create: refuse, createMany: refuse, update: refuse, uploadScreenshot: refuse, createStrategy: refuse, renameStrategy: refuse }
}

/* -------------------------------------------------------------- journal --- */

export type { Range } from './lib/period'
export interface Filters {
  range: Range
  from: string | null // custom range only
  to: string | null
  symbol: string // '' = all
  direction: '' | 'long' | 'short'
  hiddenTags: string[] // setups or move types unticked in the filter: trades carrying any of them are left out
}

/**
 * False when the trade carries a hidden tag in its setups or move types. Missed trades always pass: they are
 * counted apart from results, and the missed panel's "would be" line then reads against the filtered total.
 */
export function passesTags(t: Trade, hidden: string[]) {
  return t.result === 'missed' || !hidden.some((g) => t.setups.includes(g) || t.move_types.includes(g))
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
const NO_FILTERS: Filters = { range: 'all', from: null, to: null, symbol: '', direction: '', hiddenTags: [] }

interface Journal {
  repo: Repo
  /** Access has ended: nothing can be added or changed. */
  readOnly: boolean
  /** Live journal or backtests, set by the page that is open. Everything below belongs to it. */
  space: Space
  /** Route prefix of the open space. */
  base: string
  strategies: Strategy[]
  /** A strategy id, or ALL. Everything below (trades, filtered, stats) is scoped to it. */
  strategyId: string
  setStrategyId(id: string): void
  /** Trade count per strategy id. */
  strategyCounts: Record<string, number>
  addStrategy(name: string): Promise<Strategy>
  renameStrategy(id: string, name: string): Promise<void>
  removeStrategy(id: string): Promise<void>
  trades: NumberedTrade[] // every trade of the current strategy, numbered
  filtered: NumberedTrade[] // after global filters
  /** Every trade of the account, live and backtest: only for suggesting tags and symbols already in use. */
  allTrades: Trade[]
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
  const readOnly = useAccess().status === 'expired'
  const { t } = usePrefs()
  const tRef = useRef(t)
  tRef.current = t
  const repo = useMemo(() => {
    if (mode !== 'cloud' || !userId) return demoRepo()
    return readOnly ? withoutWrites(cloudRepo(userId), () => tRef.current('access.readOnly')) : cloudRepo(userId)
  }, [mode, userId, readOnly])
  const [raw, setRaw] = useState<Trade[]>([])
  const [allStrategies, setStrategies] = useState<Strategy[]>([])
  const space: Space = useLocation().pathname.startsWith('/app/backtest') ? 'backtest' : 'live'
  const strategies = useMemo(() => allStrategies.filter((s) => s.kind === space), [allStrategies, space])
  // The open strategy and the filters are remembered separately for each space.
  const strategyKey = `strategy:${space === 'backtest' ? 'backtest:' : ''}${userId ?? 'demo'}`
  const [pickedNow, setPickedNow] = useState<Record<string, string>>({})
  const picked = pickedNow[strategyKey] ?? localStorage.getItem(strategyKey)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [spaceFilters, setSpaceFilters] = useState<Record<Space, Filters>>({ live: NO_FILTERS, backtest: NO_FILTERS })
  const filters = spaceFilters[space]
  const setFilters = useCallback((f: Filters) => setSpaceFilters((all) => ({ ...all, [space]: f })), [space])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      let list = await repo.listStrategies()
      // The live journal always has at least one strategy.
      if (!list.some((s) => s.kind === 'live')) {
        try {
          await repo.createStrategy('Main', 'live')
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

  // A remembered strategy that no longer exists falls back to all of them; with a single strategy, "all" is that one.
  // Backtests open on the first strategy: variants of one idea shouldn't be added up unless asked to.
  const strategyId =
    picked && strategies.some((s) => s.id === picked)
      ? picked
      : strategies.length === 1 || (space === 'backtest' && picked === null && strategies.length)
        ? strategies[0].id
        : ALL
  const setStrategyId = useCallback(
    (id: string) => {
      setPickedNow((p) => ({ ...p, [strategyKey]: id }))
      localStorage.setItem(strategyKey, id)
    },
    [strategyKey],
  )
  /** Where new and imported trades go: the open strategy, or the first one in the "all" view. */
  const targetStrategy = strategyId !== ALL ? strategyId : (strategies[0]?.id ?? '')
  /** The same, creating a first strategy when the space has none yet (backtesting starts out empty). */
  const ensureTarget = useCallback(async () => {
    if (targetStrategy) return targetStrategy
    const s = await repo.createStrategy('Backtest', space)
    setStrategies((xs) => [...xs, s])
    return s.id
  }, [repo, space, targetStrategy])
  const scoped = useMemo(() => {
    const ids = new Set(strategies.map((s) => s.id))
    return raw.filter((t) => ids.has(t.strategy_id))
  }, [raw, strategies])
  const strategyCounts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const t of scoped) c[t.strategy_id] = (c[t.strategy_id] ?? 0) + 1
    return c
  }, [scoped])

  const numbered = useMemo(() => numberPerStrategy(scoped), [scoped])
  const trades = useMemo(() => (strategyId === ALL ? numbered : numbered.filter((t) => t.strategy_id === strategyId)), [numbered, strategyId])
  const filtered = useMemo(
    () =>
      trades.filter(
        (t) =>
          inRange(t, filters) &&
          (!filters.symbol || t.symbol === filters.symbol) &&
          (!filters.direction || t.direction === filters.direction) &&
          passesTags(t, filters.hiddenTags),
      ),
    [trades, filters],
  )

  const value = useMemo<Journal>(
    () => ({
      repo,
      readOnly,
      space,
      base: space === 'backtest' ? '/app/backtest' : '/app',
      strategies,
      strategyId,
      setStrategyId,
      strategyCounts,
      async addStrategy(name) {
        const s = await repo.createStrategy(name, space)
        setStrategies((xs) => [...xs, s])
        setStrategyId(s.id)
        return s
      },
      async renameStrategy(id, name) {
        const s = await repo.renameStrategy(id, name)
        setStrategies((xs) => xs.map((x) => (x.id === id ? s : x)))
      },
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
      allTrades: raw,
      loading,
      error,
      filters,
      setFilters,
      async save(input, id) {
        if (!input.strategy_id) input = { ...input, strategy_id: await ensureTarget() }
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
        const strategy_id = await ensureTarget()
        const created = await repo.createMany(inputs.map((input) => ({ ...input, strategy_id })))
        setRaw((xs) => [...xs, ...created])
        return created.length
      },
      async importItems(items, onProgress) {
        const strategy_id = await ensureTarget()
        const created: Trade[] = []
        try {
          // 20 trades at a time: their screenshots upload in parallel, then one insert saves them.
          for (const part of chunks(items, 20)) {
            const inputs = await pool(part, 4, async ({ input, images }) => {
              const uploaded = await pool(images, 3, (img) => repo.uploadScreenshot(img))
              return { ...input, strategy_id, screenshots: [...input.screenshots, ...uploaded] }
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
      exportBackup: (onProgress) => buildBackup(repo, allStrategies, raw, onProgress),
      planRestore: (file) => readBackup(file, { strategies: allStrategies, trades: raw }),
      async restore(plan, onProgress) {
        const { trades: created, strategies: added } = await applyBackup(repo, plan, allStrategies, onProgress)
        setStrategies((xs) => [...xs, ...added])
        setRaw((xs) => [...xs, ...created])
        return created.length
      },
      async resetDemoData() {
        await resetDemo()
        await load()
      },
    }),
    [repo, readOnly, raw, trades, filtered, loading, error, filters, setFilters, load, space, allStrategies, strategies, strategyId, setStrategyId, strategyCounts, ensureTarget],
  )

  return <JournalCtx.Provider value={value}>{children}</JournalCtx.Provider>
}
