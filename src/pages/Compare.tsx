import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { ALL, useJournal, usePrefs } from '../state'
import { compareGroups, DIMENSIONS, niceTicks, type CompareGroup, type Dimension } from '../lib/compare'
import { isClosed, summarize, type Summary } from '../lib/stats'
import { fmtNum, fmtPct, fmtR, tone } from '../lib/format'
import { Segmented } from '../components/ui'
import { Dropdown, MultiSelect } from '../components/Dropdown'
import { CompareChart, type ComparePoint } from '../components/charts'

type View = 'cards' | 'table'
type XAxisMode = 'trades' | 'date'

/** A choice that survives leaving the page. */
function useRemembered<T extends string>(key: string, allowed: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key) as T | null
    return saved && allowed.includes(saved) ? saved : allowed[0]
  })
  return [value, (v) => (setValue(v), localStorage.setItem(key, v))]
}

const time = (d: string) => Date.parse(`${d}T00:00:00Z`)

/** Tick dates: quarters within about a year, otherwise at most seven Januaries. */
function dateTicks([from, to]: [number, number]): number[] {
  const years = new Date(to).getUTCFullYear() - new Date(from).getUTCFullYear()
  const short = to - from <= 400 * 86_400_000
  const step = short ? 3 : 12 * Math.ceil((years + 1) / 7)
  const out: number[] = []
  for (let m = 0; ; m += step) {
    const x = Date.UTC(new Date(from).getUTCFullYear(), m, 1)
    if (x > to) return out
    if (x >= from) out.push(x)
  }
}

function Stat({ label, value, className, sub }: { label: string; value: string; className?: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[12px] text-muted">{label}</dt>
      <dd className={clsx('num mt-0.5 text-[15px] font-medium', className)}>{value}</dd>
      {sub && <dd className="num text-[11px] text-faint">{sub}</dd>}
    </div>
  )
}

const COLUMNS: { key: string; label: Parameters<ReturnType<typeof usePrefs>['t']>[0]; get(s: Summary): number | null; fmt(v: number | null): string; toned?: boolean }[] = [
  { key: 'closed', label: 'kpi.trades', get: (s) => s.closed, fmt: String },
  { key: 'netR', label: 'cmp.result', get: (s) => s.netR, fmt: fmtR, toned: true },
  { key: 'winRate', label: 'kpi.winRate', get: (s) => s.winRate, fmt: fmtPct },
  { key: 'expectancy', label: 'cmp.avgTrade', get: (s) => s.expectancy, fmt: fmtR, toned: true },
  { key: 'profitFactor', label: 'cmp.profitFactor', get: (s) => s.profitFactor, fmt: fmtNum },
  { key: 'maxDrawdown', label: 'kpi.maxDd', get: (s) => (s.maxDrawdown ? -s.maxDrawdown : 0), fmt: fmtR },
  { key: 'win', label: 'cmp.winStreak', get: (s) => s.bestWinStreak, fmt: String },
  { key: 'loss', label: 'cmp.lossStreak', get: (s) => s.worstLossStreak, fmt: String },
]

function CompareTable({ groups, total }: { groups: CompareGroup[]; total: Summary }) {
  const { t } = usePrefs()
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null)
  const rows = useMemo(() => {
    const col = COLUMNS.find((c) => c.key === sort?.key)
    if (!col || !sort) return groups
    const v = (g: CompareGroup) => col.get(g.s) ?? -Infinity
    return [...groups].sort((a, b) => (v(a) === v(b) ? 0 : v(a) < v(b) === sort.desc ? 1 : -1))
  }, [groups, sort])
  const cells = (s: Summary) =>
    COLUMNS.map((c) => (
      <td key={c.key} className={clsx('num px-3 py-2.5 text-right whitespace-nowrap last:pr-5', c.toned && tone(c.get(s)))}>
        {c.fmt(c.get(s))}
      </td>
    ))
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead className="border-b border-line text-[12px] text-muted">
          <tr>
            <th className="h-9 pl-5 text-left font-normal">
              {/* Back to the natural order: years by year, tags by number of trades. */}
              <button type="button" onClick={() => setSort(null)} className={clsx('hover:text-fg', !sort && 'text-fg')}>
                {t('break.name')}
              </button>
            </th>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                aria-sort={sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}
                className="h-9 px-3 text-right font-normal whitespace-nowrap last:pr-5"
              >
                <button
                  type="button"
                  onClick={() => setSort((p) => ({ key: c.key, desc: p?.key === c.key ? !p.desc : true }))}
                  className={clsx('inline-flex items-center gap-1 hover:text-fg', sort?.key === c.key && 'text-fg')}
                >
                  {t(c.label)}
                  {sort?.key === c.key && (sort.desc ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key} className="border-b border-line/60">
              <td className="py-2.5 pr-3 pl-5 font-medium">{g.label}</td>
              {cells(g.s)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="text-muted">
            <td className="py-2.5 pr-3 pl-5">{t('cmp.total')}</td>
            {cells(total)}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** Backtest results split by year, symbol, setup and so on, side by side. */
export default function ComparePage() {
  const { t, lang } = usePrefs()
  const { trades, filtered, loading, error, strategies, strategyId, setStrategyId, base } = useJournal()
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const [by, setBy] = useRemembered<Dimension>('compare:by', DIMENSIONS)
  const [view, setView] = useRemembered<View>('compare:view', ['cards', 'table'])
  const [axis, setAxis] = useRemembered<XAxisMode>('compare:axis', ['trades', 'date'])
  const [scale, setScale] = useRemembered<'own' | 'same'>('compare:scale', ['own', 'same'])
  const [hidden, setHidden] = useState<Partial<Record<Dimension, string[]>>>({})

  const groups = useMemo(
    () => compareGroups(filtered, by, { locale, strategies, label: (k) => t(k === 'noDate' ? 'cmp.noDate' : k === 'noTag' ? 'cmp.noTag' : `dir.${k}`) }),
    [filtered, by, locale, strategies, t],
  )
  const off = hidden[by] ?? []
  const shown = groups.filter((g) => !off.includes(g.label))
  // Every shown trade once, even when several tags put it in several groups.
  const total = useMemo(() => {
    const ids = new Set(groups.filter((g) => !(hidden[by] ?? []).includes(g.label)).flatMap((g) => g.trades.map((x) => x.id)))
    return summarize(filtered.filter((x) => ids.has(x.id)))
  }, [groups, hidden, by, filtered])

  if (loading) return <p className="py-20 text-center text-[13px] text-muted">{t('common.loading')}</p>
  if (error) return <p className="rounded-md border border-neg/30 bg-neg/5 px-3 py-2 text-[13px] text-neg">{error}</p>
  if (!trades.some(isClosed))
    return (
      <div className="rounded-xl border border-line bg-surface px-6 py-16 text-center">
        <h2 className="text-[14px] font-medium">{t('cmp.empty')}</h2>
        <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">{t('cmp.emptyBody')}</p>
        <Link to={`${base}/journal`} className="mt-5 inline-flex h-8 items-center rounded-md border border-line px-3 text-[13px] font-medium hover:bg-raised">
          {t('cmp.emptyAction')}
        </Link>
      </div>
    )

  // Axes. Shared across cards on request; a year card always spans its own January to December.
  const bounds = (gs: CompareGroup[]) => gs.flatMap((g) => g.curve.map((p) => p.equity))
  const all = bounds(shown)
  const shared = niceTicks(Math.min(0, ...all), Math.max(0, ...all))
  const times = shown.flatMap((g) => g.curve.slice(1).map((p) => time(p.date)))
  const range: [number, number] = [Math.min(...times), Math.max(...times)]

  const card = (g: CompareGroup) => {
    const own = bounds([g])
    const yTicks = scale === 'same' ? shared : niceTicks(Math.min(0, ...own), Math.max(0, ...own))
    const year = by === 'year' && g.key ? Number(g.key) : null
    const xDomain: [number, number] = axis === 'trades' ? [0, g.s.closed] : year ? [Date.UTC(year, 0, 1), Date.UTC(year, 11, 31)] : range
    const data: ComparePoint[] = g.curve.map((p) => ({ ...p, x: axis === 'trades' ? p.i : p.i === 0 ? xDomain[0] : time(p.date) }))
    const quarters = xDomain[1] - xDomain[0] <= 400 * 86_400_000
    return (
      <section key={g.key} className="min-w-0 rounded-xl border border-line bg-surface">
        <header className="flex items-baseline justify-between gap-3 px-4 pt-4 sm:px-5">
          <h2 className="truncate text-[14px] font-medium">{g.label}</h2>
          <span className="num shrink-0 text-[12px] text-faint">{t('cmp.trades', { n: g.s.closed })}</span>
        </header>
        <div className="pt-2">
          <CompareChart
            data={data}
            xDomain={xDomain}
            xTicks={axis === 'date' ? dateTicks(xDomain) : undefined}
            fmtX={(x) => (axis === 'trades' ? String(x) : new Date(x).toLocaleDateString(locale, { timeZone: 'UTC', ...(quarters ? { month: 'short' } : { year: 'numeric' }) }))}
            yTicks={yTicks}
          />
        </div>
        <dl className="grid grid-cols-3 gap-x-3 gap-y-3 px-4 pt-3 pb-4 sm:px-5">
          <Stat label={t('cmp.result')} value={fmtR(g.s.netR)} className={tone(g.s.netR)} />
          <Stat label={t('kpi.winRate')} value={fmtPct(g.s.winRate)} sub={t('kpi.wl', { w: g.s.wins, l: g.s.losses, b: g.s.breakeven })} />
          <Stat label={t('cmp.avgTrade')} value={fmtR(g.s.expectancy)} className={tone(g.s.expectancy)} />
          <Stat label={t('kpi.maxDd')} value={fmtR(g.s.maxDrawdown ? -g.s.maxDrawdown : 0)} className={g.s.maxDrawdown ? 'text-neg' : ''} />
          <Stat label={t('cmp.winStreak')} value={String(g.s.bestWinStreak)} />
          <Stat label={t('cmp.lossStreak')} value={String(g.s.worstLossStreak)} />
        </dl>
      </section>
    )
  }

  const note = by === 'setup' || by === 'move' ? t('cmp.multi') : by === 'weekday' ? t('cmp.weekdayNote') : null
  const current = strategies.find((s) => s.id === strategyId)

  return (
    <div className="stagger space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* Eight choices don't fit a phone in one row: a dropdown there. */}
        <Dropdown className="md:hidden" value={by} onChange={setBy} options={DIMENSIONS.map((d) => ({ value: d, label: t(`cmp.${d}`) }))} />
        <div role="group" aria-label={t('cmp.by')} className="whitespace-nowrap max-md:hidden">
          <Segmented size="sm" value={by} onChange={setBy} options={DIMENSIONS.map((d) => ({ value: d, label: t(`cmp.${d}`) }))} />
        </div>
        <MultiSelect
          options={groups.map((g) => g.label)}
          value={shown.map((g) => g.label)}
          onChange={(v) => setHidden((h) => ({ ...h, [by]: groups.map((g) => g.label).filter((l) => !v.includes(l)) }))}
          label={t('cmp.shown', { n: shown.length, m: groups.length })}
          searchPlaceholder={t('cmp.search')}
          clearLabel={t('cmp.showAll')}
          showClear={shown.length < groups.length}
          onClear={() => setHidden((h) => ({ ...h, [by]: [] }))}
        />
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {view === 'cards' && (
            <>
              <label className="mr-1 flex cursor-pointer items-center gap-2 text-[12px] text-muted hover:text-fg">
                <input type="checkbox" checked={scale === 'same'} onChange={(e) => setScale(e.target.checked ? 'same' : 'own')} className="peer sr-only" />
                <span
                  aria-hidden
                  className="relative h-4 w-7 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 after:absolute after:top-0.5 after:left-0.5 after:size-3 after:rounded-full after:bg-surface after:transition-transform peer-checked:after:translate-x-3"
                />
                {t('cmp.sameScale')}
              </label>
              <Segmented size="sm" value={axis} onChange={setAxis} options={[{ value: 'trades', label: t('cmp.byTrades') }, { value: 'date', label: t('cmp.byDate') }]} />
            </>
          )}
          <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'cards', label: t('cmp.cards') }, { value: 'table', label: t('cmp.table') }]} />
        </div>
      </div>

      {by === 'strategy' && current && strategies.length > 1 && (
        <p className="text-[13px] text-muted">
          {t('cmp.oneStrategy', { name: current.name })}{' '}
          <button type="button" onClick={() => setStrategyId(ALL)} className="text-fg underline underline-offset-4">
            {t('cmp.openAll')}
          </button>
        </p>
      )}
      {note && <p className="text-[12px] text-faint">{note}</p>}

      {!shown.length ? (
        <p className="rounded-xl border border-line bg-surface py-16 text-center text-[13px] text-muted">{t('cmp.noneShown')}</p>
      ) : view === 'cards' ? (
        <div className="grid gap-4 lg:grid-cols-2">{shown.map(card)}</div>
      ) : (
        <CompareTable groups={shown} total={total} />
      )}
    </div>
  )
}
