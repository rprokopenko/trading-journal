import { useMemo, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { AlertTriangle, CircleX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useJournal, usePrefs } from '../state'
import { byMonth, equityCurve, groupBy, idealResult, isMistake, summarize, type GroupRow, type Summary } from '../lib/stats'
import { fmtDate, fmtMonth, fmtPct, fmtR, tone } from '../lib/format'
import type { NumberedTrade, Trade } from '../lib/types'
import { Card, Segmented, Tag } from '../components/ui'
import { EquityChart, MonthlyChart } from '../components/charts'
import { EmptyState } from '../components/EmptyState'
import { MultiSelect } from '../components/Dropdown'
import TradeDrawer from '../components/TradeDrawer'
import { useCountUp } from '../lib/motion'

function Kpi({
  label,
  hint,
  n,
  fmt,
  sub,
  valueClass,
}: {
  label: string
  n: number | null
  fmt(n: number | null): string
  sub?: ReactNode
  valueClass?: string
  hint?: string
}) {
  const shown = useCountUp(n ?? 0)
  return (
    <div className="min-w-0 px-4 py-3.5 sm:px-5 sm:py-4 max-sm:last:col-span-2">
      <div className="text-[12px] text-muted" title={hint}>
        {label}
      </div>
      <div className={clsx('num mt-1 text-[22px] leading-none sm:text-[24px] tracking-tight', valueClass)}>{n === null ? fmt(null) : fmt(shown)}</div>
      {sub && <div className="num mt-2 truncate text-[11px] text-faint">{sub}</div>}
    </div>
  )
}

function Breakdown({ rows, total }: { rows: GroupRow[]; total?: { label: string; trades: number; winRate: number | null; netR: number } }) {
  const { t } = usePrefs()
  const max = Math.max(...rows.map((r) => Math.abs(r.netR)), 1)
  return (
    <table className="w-full text-[13px]">
      <thead className="sticky top-0 z-[1] bg-surface text-[11px] text-faint">
        <tr>
          <th className="py-2 pl-4 text-left font-normal sm:pl-5">{t('break.name')}</th>
          <th className="py-2 pl-3 text-right font-normal whitespace-nowrap">
            <span className="sm:hidden">{t('break.tradesShort')}</span>
            <span className="max-sm:hidden">{t('kpi.trades')}</span>
          </th>
          <th className="py-2 pl-3 text-right font-normal whitespace-nowrap">
            <span className="sm:hidden">WR</span>
            <span className="max-sm:hidden">{t('kpi.winRate')}</span>
          </th>
          <th className="py-2 pr-4 text-right font-normal sm:w-44 sm:pr-5">{t('kpi.netR')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-line/60">
            <td className="max-w-0 py-2 pr-3 pl-4 max-sm:w-full sm:max-w-none sm:pl-5">
              <Tag name={r.key} />
            </td>
            <td className="num py-2 pl-3 text-right text-muted">{r.trades}</td>
            <td className="num py-2 pl-3 text-right text-muted">{fmtPct(r.winRate)}</td>
            <td className="py-2 pr-4 sm:pr-5">
              <div className="flex items-center justify-end gap-3">
                <div className="relative hidden h-1.5 flex-1 sm:block">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                  <div
                    className={clsx('anim-grow-x absolute inset-y-0 rounded-full', r.netR >= 0 ? 'left-1/2 origin-left bg-pos' : 'right-1/2 origin-right bg-neg')}
                    style={{ width: `${(Math.abs(r.netR) / max) * 50}%` }}
                  />
                </div>
                <span className={clsx('num w-16 text-right', tone(r.netR))}>{fmtR(r.netR)}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
      {total && (
        <tfoot className="sticky bottom-0 bg-surface">
          <tr className="border-t border-line-strong bg-raised/40">
            <td className="py-2.5 pr-3 pl-4 text-[12px] text-muted sm:pl-5">{total.label}</td>
            <td className="num py-2.5 pl-3 text-right">{total.trades}</td>
            <td className="num py-2.5 pl-3 text-right">{fmtPct(total.winRate)}</td>
            <td className={clsx('num py-2.5 pr-4 text-right font-medium sm:pr-5', tone(total.netR))}>{fmtR(total.netR)}</td>
          </tr>
        </tfoot>
      )}
    </table>
  )
}

/** Missed trades: compact, but tinted so they still stand out. Rows open the trade. */
function MissedPanel({ trades, s, onOpen }: { trades: NumberedTrade[]; s: Summary; onOpen(t: NumberedTrade): void }) {
  const { t, lang } = usePrefs()
  return (
    <section className="rounded-xl border border-warn/30 bg-warn/[0.04]">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pt-4 pb-3 sm:px-5">
        <div className="flex items-center gap-2 text-[13px] font-medium text-warn">
          <AlertTriangle size={14} /> {t('missed.title')}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted">
          <span>
            <span className="num mr-1.5 text-[16px] font-medium text-warn">{fmtR(s.missedPotential, { sign: false })}</span>
            {t('missed.left')}
          </span>
          <span>
            <span className="num mr-1.5 text-[16px] text-fg">{s.missed}</span>
            {t('missed.count')}
          </span>
          {s.captureRatio !== null && (
            <span>
              <span className="num mr-1.5 text-[16px] text-fg">{fmtPct(s.captureRatio)}</span>
              {t('missed.captured')}
            </span>
          )}
        </div>
      </header>
      <table className="w-full border-t border-warn/15 text-[13px]">
        <tbody>
          {trades.map((x) => (
            <tr key={x.id} onClick={() => onOpen(x)} className="cursor-pointer border-b border-line/50 last:border-0 hover:bg-warn/[0.06]">
              <td className="num w-px py-2 pr-3 pl-4 text-faint sm:pr-4 sm:pl-5">{x.n}</td>
              <td className="w-px py-2 pr-3 whitespace-nowrap text-muted sm:pr-4">{fmtDate(x.opened_at, lang)}</td>
              <td className="w-px py-2 pr-4 font-medium">{x.symbol}</td>
              <td className="w-px py-2 pr-4 whitespace-nowrap text-muted max-sm:hidden">
                {x.direction ? <>{x.direction === 'long' ? '↗' : '↘'} {t(`dir.${x.direction}`)}</> : <span className="text-faint">—</span>}
              </td>
              <td className="max-w-0 truncate py-2 pr-4 text-muted">{x.notes.split('\n')[0] || x.setups.join(', ')}</td>
              <td className="num w-px py-2 pr-4 text-right whitespace-nowrap text-warn sm:pr-5">{fmtR(x.potential_rr)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-warn/15 px-4 py-2.5 sm:px-5 text-[12px] text-muted">
        {t('missed.would', { now: fmtR(s.netR), then: fmtR(s.netR + s.missedPotential) })}
      </p>
    </section>
  )
}

/** One line from the actual result to the one without mistakes and missed trades. */
function IdealPanel({ trades }: { trades: Trade[] }) {
  const { t } = usePrefs()
  const x = useMemo(() => idealResult(trades), [trades])
  if (!x.mistakes && !x.missed) return null
  const cell = (label: string, value: string, cls: string, sub: string) => (
    <div className="min-w-0 px-4 py-3.5 sm:px-5">
      <div className="text-[12px] text-muted">{label}</div>
      <div className={clsx('num mt-1 text-[20px]', cls)}>{value}</div>
      <div className="mt-0.5 text-[11px] text-faint">{sub}</div>
    </div>
  )
  return (
    <section aria-label={t('ideal.title')} className="grid grid-cols-2 rounded-xl border border-line bg-surface lg:grid-cols-4 lg:divide-x lg:divide-line">
      {cell(t('ideal.now'), fmtR(x.now), tone(x.now), t('ideal.nowSub'))}
      {cell(t('ideal.mistakes'), fmtR(x.mistakesR), tone(x.mistakesR), t('ideal.trades', { n: x.mistakes }))}
      {cell(
        t('ideal.missed'),
        fmtR(x.missedR),
        x.missedR ? 'text-warn' : '',
        t('ideal.trades', { n: x.missed }) + (x.missedNoPlan ? ` · ${t('ideal.noPlan', { n: x.missedNoPlan })}` : ''),
      )}
      <div className="min-w-0 rounded-r-xl bg-raised/50 px-4 py-3.5 max-lg:rounded-tl-xl sm:px-5">
        <div className="text-[12px] text-muted">{t('ideal.would')}</div>
        <div className={clsx('num mt-1 text-[20px] font-medium', tone(x.would))}>{fmtR(x.would)}</div>
        <div className="mt-0.5 text-[11px] text-faint">{t('ideal.diff', { d: fmtR(Math.round((x.would - x.now) * 100) / 100) })}</div>
      </div>
    </section>
  )
}

const MISTAKE_ROWS = 8

/** Closed trades tagged as mistakes: what they cost and what the result would be without them. */
function MistakesPanel({ trades, s, onOpen }: { trades: NumberedTrade[]; s: Summary; onOpen(t: NumberedTrade): void }) {
  const { t, lang } = usePrefs()
  const { base } = useJournal()
  const r = Math.round(trades.reduce((a, x) => a + (x.rr ?? 0), 0) * 100) / 100
  const losses = trades.filter((x) => (x.rr ?? 0) < 0).length
  return (
    <section className="rounded-xl border border-neg/30 bg-neg/[0.04]">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pt-4 pb-3 sm:px-5">
        <div className="flex items-center gap-2 text-[13px] font-medium text-neg">
          <CircleX size={14} /> {t('mistakes.title')}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px] text-muted">
          <span>
            <span className={clsx('num mr-1.5 text-[16px] font-medium', tone(r))}>{fmtR(r)}</span>
            {t('mistakes.result')}
          </span>
          <span>
            <span className="num mr-1.5 text-[16px] text-fg">{trades.length}</span>
            {t('mistakes.count', { n: s.closed })}
          </span>
          <span>
            <span className="num mr-1.5 text-[16px] text-fg">{losses}</span>
            {t('mistakes.losses')}
          </span>
        </div>
      </header>
      <table className="w-full border-t border-neg/15 text-[13px]">
        <tbody>
          {trades.slice(0, MISTAKE_ROWS).map((x) => (
            <tr key={x.id} onClick={() => onOpen(x)} className="cursor-pointer border-b border-line/50 last:border-0 hover:bg-neg/[0.06]">
              <td className="num w-px py-2 pr-3 pl-4 text-faint sm:pr-4 sm:pl-5">{x.n}</td>
              <td className="w-px py-2 pr-3 whitespace-nowrap text-muted sm:pr-4">{fmtDate(x.closed_at ?? x.opened_at, lang)}</td>
              <td className="w-px py-2 pr-4 font-medium">{x.symbol}</td>
              <td className="w-px py-2 pr-4 whitespace-nowrap text-muted max-sm:hidden">
                {x.direction ? <>{x.direction === 'long' ? '↗' : '↘'} {t(`dir.${x.direction}`)}</> : <span className="text-faint">—</span>}
              </td>
              <td className="max-w-0 truncate py-2 pr-4 text-muted">{x.notes.split('\n')[0] || x.setups.join(', ')}</td>
              <td className={clsx('num w-px py-2 pr-4 text-right whitespace-nowrap sm:pr-5', tone(x.rr))}>{fmtR(x.rr)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-neg/15 px-4 py-2.5 text-[12px] text-muted sm:px-5">
        <span>{t('mistakes.would', { now: fmtR(s.netR), then: fmtR(Math.round((s.netR - r) * 100) / 100) })}</span>
        {trades.length > MISTAKE_ROWS && (
          <Link to={`${base}/journal`} className="text-faint hover:text-fg">
            {t('missed.more', { n: trades.length - MISTAKE_ROWS })}
          </Link>
        )}
      </p>
    </section>
  )
}

type Dim = 'setups' | 'move' | 'direction' | 'symbol'
type View = 'chart' | 'table'

export default function Overview() {
  const { t, lang } = usePrefs()
  const { filtered, loading, base } = useJournal()
  const [dim, setDim] = useState<Dim>('setups')
  const [picked, setPicked] = useState<Record<Dim, string[]>>({ setups: [], move: [], direction: [], symbol: [] })
  const [editing, setEditing] = useState<NumberedTrade | null>(null)
  const [eqView, setEqView] = useState<View>('chart')
  const [moView, setMoView] = useState<View>('chart')

  const s = useMemo(() => summarize(filtered), [filtered])
  const missedTrades = useMemo(() => filtered.filter((x) => x.result === 'missed').sort((a, b) => b.n - a.n), [filtered])
  const mistakeTrades = useMemo(() => filtered.filter(isMistake).sort((a, b) => b.n - a.n), [filtered])
  const curve = useMemo(() => equityCurve(filtered), [filtered])
  const months = useMemo(() => byMonth(filtered), [filtered])
  const keysOf = useMemo(
    () =>
      ({
        setups: (x: Trade) => x.setups,
        move: (x: Trade) => x.move_types,
        direction: (x: Trade) => [t(x.direction ? `dir.${x.direction}` : 'dir.none')],
        symbol: (x: Trade) => [x.symbol || '—'],
      })[dim],
    [dim, t],
  )
  const allGroups = useMemo(() => groupBy(filtered, keysOf), [filtered, keysOf])
  const sel = picked[dim].filter((k) => allGroups.some((g) => g.key === k))
  const groups = sel.length ? allGroups.filter((g) => sel.includes(g.key)) : allGroups
  // Combined result of the picked values: each trade counted once even if it carries several of them.
  const total = useMemo(() => {
    if (sel.length < 2) return undefined
    const sm = summarize(filtered.filter((x) => keysOf(x).some((k) => sel.includes(k))))
    return { label: t('break.total'), trades: sm.closed, winRate: sm.winRate, netR: sm.netR }
  }, [filtered, keysOf, sel, t])

  if (loading) return <p className="py-20 text-center text-[13px] text-muted">{t('common.loading')}</p>
  if (!filtered.length)
    return (
      <div className="rounded-xl border border-line bg-surface">
        <EmptyState action={<Link to={`${base}/journal`} className="text-[13px] underline underline-offset-4">{t('journal.new')} →</Link>} />
      </div>
    )

  const viewToggle = (v: View, set: (v: View) => void) => (
    <Segmented size="sm" value={v} onChange={set} options={[{ value: 'chart', label: t('chart.chart') }, { value: 'table', label: t('chart.table') }]} />
  )

  return (
    <div className="stagger space-y-4">
      <section className="grid grid-cols-2 divide-line rounded-xl border border-line bg-surface sm:grid-cols-3 lg:grid-cols-5 lg:divide-x [&>*]:border-line max-lg:[&>*]:border-b">
        <Kpi label={t('kpi.netR')} n={s.netR} fmt={fmtR} valueClass={tone(s.netR)} sub={t('kpi.wl', { w: s.wins, l: s.losses, b: s.breakeven })} />
        <Kpi label={t('kpi.winRate')} hint={t('kpi.winRateHint')} n={s.winRate} fmt={fmtPct} sub={t('kpi.streaks', { w: s.bestWinStreak, l: s.worstLossStreak })} />
        <Kpi label={t('kpi.avgWin')} n={s.avgWin} fmt={fmtR} valueClass={tone(s.avgWin)} />
        <Kpi label={t('kpi.maxDd')} n={-s.maxDrawdown} fmt={(v) => (v ? fmtR(v) : '0R')} valueClass={s.maxDrawdown ? 'text-neg' : ''} />
        <Kpi label={t('kpi.trades')} n={s.closed} fmt={(v) => String(Math.round(v ?? 0))} sub={t('kpi.missedSub', { m: s.missed })} />
      </section>

      <IdealPanel trades={filtered} />

      <Card title={t('chart.equity')} sub={t('chart.equitySub')} action={viewToggle(eqView, setEqView)}>
        {eqView === 'chart' ? (
          <div className="pt-2 pb-3">
            <EquityChart data={curve} />
          </div>
        ) : (
          <div className="mt-3 max-h-[340px] overflow-auto border-t border-line">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface text-[11px] text-faint">
                <tr>
                  <th className="py-2 pl-5 text-left font-normal">#</th>
                  <th className="py-2 text-left font-normal">{t('col.closed')}</th>
                  <th className="py-2 text-right font-normal">R</th>
                  <th className="py-2 text-right font-normal">{t('kpi.netR')}</th>
                  <th className="py-2 pr-5 text-right font-normal">{t('chart.drawdown')}</th>
                </tr>
              </thead>
              <tbody className="num">
                {curve.slice(1).map((p) => (
                  <tr key={p.i} className="border-t border-line/60">
                    <td className="py-1.5 pl-5 text-faint">{p.n}</td>
                    <td className="py-1.5 font-sans text-muted">{fmtDate(p.date, lang, true)}</td>
                    <td className={clsx('py-1.5 text-right', tone(p.r))}>{fmtR(p.r)}</td>
                    <td className="py-1.5 text-right">{fmtR(p.equity)}</td>
                    <td className="py-1.5 pr-5 text-right text-muted">{fmtR(p.drawdown)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
      <Card title={t('chart.monthly')} action={viewToggle(moView, setMoView)}>
          {moView === 'chart' ? (
            <div className="pt-2 pb-3">
              <MonthlyChart data={months} />
            </div>
          ) : (
            <table className="mt-3 w-full text-[13px]">
              <thead className="text-[11px] text-faint">
                <tr>
                  <th className="py-2 pl-5 text-left font-normal">{t('chart.month')}</th>
                  <th className="py-2 text-right font-normal">{t('kpi.trades')}</th>
                  <th className="py-2 text-right font-normal">{t('kpi.winRate')}</th>
                  <th className="py-2 pr-5 text-right font-normal">R</th>
                </tr>
              </thead>
              <tbody className="num">
                {months.map((m) => (
                  <tr key={m.month} className="border-t border-line/60">
                    <td className="py-1.5 pl-5 font-sans capitalize">{fmtMonth(m.month, lang)}</td>
                    <td className="py-1.5 text-right text-muted">{m.trades}</td>
                    <td className="py-1.5 text-right text-muted">{fmtPct(m.winRate)}</td>
                    <td className={clsx('py-1.5 pr-5 text-right', tone(m.r))}>{fmtR(m.r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

      <div className="relative max-lg:contents">
      <Card
        className="flex flex-col lg:absolute lg:inset-0"
        title={{ setups: t('break.setups'), move: t('break.move'), direction: t('break.direction'), symbol: t('break.symbol') }[dim]}
        action={
          <Segmented<Dim>
            size="sm"
            value={dim}
            onChange={setDim}
            options={[
              { value: 'setups', label: t('col.setups') },
              { value: 'move', label: t('col.move') },
              { value: 'direction', label: t('col.direction') },
              { value: 'symbol', label: t('col.symbol') },
            ]}
          />
        }
      >
        <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 sm:px-5">
          <MultiSelect
            options={allGroups.map((g) => g.key)}
            value={sel}
            onChange={(v) => setPicked((p) => ({ ...p, [dim]: v }))}
            label={sel.length ? t('break.picked', { n: sel.length }) : t('break.all')}
            searchPlaceholder={t('break.search')}
            clearLabel={t('break.clear')}
            renderOption={(o) => <Tag name={o} />}
          />
          {sel.map((k) => (
            <Tag key={k} name={k} onRemove={() => setPicked((p) => ({ ...p, [dim]: sel.filter((x) => x !== k) }))} />
          ))}
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-auto pb-1 max-lg:max-h-[420px]">
          <Breakdown rows={groups} total={total} />
        </div>
      </Card>
      </div>


      </div>

      {s.missed > 0 && <MissedPanel trades={missedTrades} s={s} onOpen={setEditing} />}
      {mistakeTrades.length > 0 && <MistakesPanel trades={mistakeTrades} s={s} onOpen={setEditing} />}
      {editing && <TradeDrawer trade={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
