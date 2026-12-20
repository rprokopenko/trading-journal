import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useJournal, usePrefs, passesTags } from '../state'
import type { NumberedTrade } from '../lib/types'
import { isClosed, isMistake } from '../lib/stats'
import { fmtDate, fmtR, tone } from '../lib/format'
import { Button } from '../components/ui'
import { ResultBadge } from '../components/ResultBadge'
import TradeDrawer from '../components/TradeDrawer'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const round = (x: number) => Math.round(x * 100) / 100
/** A trade belongs to the day its result was realised. */
const dayOf = (t: NumberedTrade) => t.closed_at ?? t.opened_at

interface Day {
  r: number
  closed: NumberedTrade[]
  missed: NumberedTrade[]
  mistakes: number
}

export default function CalendarPage() {
  const { t, lang } = usePrefs()
  const { trades, filters } = useJournal()
  // Symbol, direction and tag filters apply; the date range does not — the month is the range here.
  const filtered = useMemo(
    () => trades.filter((x) => (!filters.symbol || x.symbol === filters.symbol) && (!filters.direction || x.direction === filters.direction) && passesTags(x, filters.hiddenTags)),
    [trades, filters.symbol, filters.direction, filters.hiddenTags],
  )
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const today = iso(new Date())
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<NumberedTrade | null>(null)

  const days = useMemo(() => {
    const map = new Map<string, Day>()
    for (const tr of filtered) {
      const d = dayOf(tr)
      if (!d) continue
      const day = map.get(d) ?? { r: 0, closed: [], missed: [], mistakes: 0 }
      if (isClosed(tr)) {
        day.closed.push(tr)
        day.r = round(day.r + (tr.rr as number))
        if (isMistake(tr)) day.mistakes++
      } else if (tr.result === 'missed') day.missed.push(tr)
      map.set(d, day)
    }
    return map
  }, [filtered])

  // Six weeks starting on the Monday on or before the 1st.
  const weeks = useMemo(() => {
    const first = new Date(`${month}-01T00:00:00`)
    const start = new Date(first)
    start.setDate(1 - ((first.getDay() + 6) % 7))
    const cells = Array.from({ length: 42 }, (_, i) => iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
    const rows = Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
    return rows.filter((row, i) => i < 4 || row.some((d) => d.startsWith(month)))
  }, [month])

  const monthStats = useMemo(() => {
    const list = [...days.entries()].filter(([d]) => d.startsWith(month))
    const traded = list.filter(([, v]) => v.closed.length)
    return {
      r: round(traded.reduce((s, [, v]) => s + v.r, 0)),
      days: traded.length,
      trades: traded.reduce((s, [, v]) => s + v.closed.length, 0),
    }
  }, [days, month])

  useEffect(() => setSelected(null), [month])

  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).replace('.', ''))
  const title = new Date(`${month}-01T00:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' }).replace(/\s?г\.$/, '')
  const shift = (n: number) => {
    const d = new Date(`${month}-01T00:00:00`)
    d.setMonth(d.getMonth() + n)
    setMonth(iso(d).slice(0, 7))
  }
  const sel = selected ? days.get(selected) : undefined
  const selTrades = sel ? [...sel.closed, ...sel.missed].sort((a, b) => a.n - b.n) : []

  return (
    <div className="stagger space-y-4">
      <section className="rounded-xl border border-line bg-surface p-3 sm:p-5">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => (setMonth(today.slice(0, 7)), setSelected(today))}>
            {t('cal.today')}
          </Button>
          <div className="flex items-center gap-1">
            <button onClick={() => shift(-1)} className="grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <h2 className="min-w-32 text-center text-[15px] font-medium capitalize sm:min-w-40">{title}</h2>
            <button onClick={() => shift(1)} className="grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-muted">{t('cal.month')}</span>
            <span
              className={clsx(
                'num rounded-md px-2 py-1 font-medium',
                monthStats.r > 0 ? 'bg-pos/12 text-pos' : monthStats.r < 0 ? 'bg-neg/12 text-neg' : 'bg-raised text-muted',
              )}
            >
              {fmtR(monthStats.r)}
            </span>
            <span className="num rounded-md bg-raised px-2 py-1 text-muted">
              {t('cal.days', { n: monthStats.days })}
            </span>
          </div>
        </header>

        <div className="sm:overflow-x-auto">
          <div className="overflow-hidden rounded-lg border border-line sm:min-w-[760px]">
            <div className="grid grid-cols-7 border-b sm:grid-cols-[repeat(7,minmax(0,1fr))_96px] border-line bg-raised/40 text-[11px] font-medium tracking-wide text-faint uppercase">
              {weekdays.map((w) => (
                <div key={w} className="px-1 py-2 text-center sm:px-2.5 sm:text-left">
                  {w}
                </div>
              ))}
              <div className="border-l border-line px-2.5 py-2 max-sm:hidden">{t('cal.week')}</div>
            </div>

            {weeks.map((week) => {
              const wk = week.filter((d) => d.startsWith(month)).map((d) => days.get(d)).filter((x): x is Day => !!x && x.closed.length > 0)
              const weekR = round(wk.reduce((s, x) => s + x.r, 0))
              const weekTrades = wk.reduce((s, x) => s + x.closed.length, 0)
              return (
                <div key={week[0]} className="grid grid-cols-7 border-b sm:grid-cols-[repeat(7,minmax(0,1fr))_96px] border-line last:border-0">
                  {week.map((d) => {
                    const inMonth = d.startsWith(month)
                    const day = inMonth ? days.get(d) : undefined
                    const has = !!day && (day.closed.length > 0 || day.missed.length > 0)
                    const isSel = d === selected
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={!has}
                        onClick={() => setSelected(isSel ? null : d)}
                        className={clsx(
                          'flex min-h-[60px] min-w-0 flex-col items-stretch gap-1 border-r border-line p-1 text-left transition-colors max-sm:[&:nth-child(7)]:border-r-0 sm:min-h-[104px] sm:gap-1.5 sm:p-1.5',
                          has ? 'cursor-pointer hover:bg-raised/50' : 'cursor-default',
                          isSel && 'bg-raised/70 shadow-[inset_0_0_0_1px_var(--line-strong)]',
                        )}
                      >
                        <span
                          className={clsx(
                            'num grid size-5 place-items-center rounded-full text-[11px] max-sm:mx-auto sm:size-6 sm:text-[12px]',
                            d === today ? 'bg-accent font-medium text-accent-fg' : inMonth ? 'text-muted' : 'text-faint/50',
                          )}
                        >
                          {Number(d.slice(8))}
                        </span>
                        {day && day.closed.length > 0 && (
                          <div
                            className={clsx(
                              'rounded border px-0.5 py-0.5 text-center sm:rounded-md sm:px-2 sm:py-1.5 sm:text-left',
                              day.r > 0 ? 'border-pos/20 bg-pos/10' : day.r < 0 ? 'border-neg/20 bg-neg/10' : 'border-line bg-raised',
                            )}
                          >
                            <div className={clsx('num text-[10.5px] leading-tight font-medium tracking-tight sm:text-[14px] sm:tracking-normal', tone(day.r))}>
                              {fmtR(day.r)}
                            </div>
                            <div className="mt-0.5 text-[11px] text-muted max-sm:hidden">{t('cal.trades', { n: day.closed.length })}</div>
                          </div>
                        )}
                        {day && (day.mistakes > 0 || day.missed.length > 0) && (
                          <div className="flex flex-col gap-1 max-sm:flex-row max-sm:justify-center">
                            {day.mistakes > 0 && (
                              <div className="flex items-center gap-1.5 px-1 text-[11px] text-neg" title={t('cal.mistakes', { n: day.mistakes })}>
                                <span className="size-1.5 rounded-full bg-neg" />
                                <span className="max-sm:hidden">{t('cal.mistakes', { n: day.mistakes })}</span>
                              </div>
                            )}
                            {day.missed.length > 0 && (
                              <div className="flex items-center gap-1.5 px-1 text-[11px] text-warn" title={t('cal.missed', { n: day.missed.length })}>
                                <span className="size-1.5 rounded-full bg-warn" />
                                <span className="max-sm:hidden">{t('cal.missed', { n: day.missed.length })}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </button>
                    )
                  })}
                  <div className="flex flex-col justify-center gap-0.5 bg-raised/30 px-2.5 max-sm:hidden">
                    {weekTrades > 0 ? (
                      <>
                        <span className={clsx('num text-[14px] font-medium', tone(weekR))}>{fmtR(weekR)}</span>
                        <span className="text-[11px] text-faint">{t('cal.trades', { n: weekTrades })}</span>
                      </>
                    ) : (
                      <span className="text-[12px] text-faint">—</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        {/* Phones have no room for the week column: list the weekly totals under the grid. */}
        <ul className="mt-3 divide-y divide-line/60 rounded-lg border border-line text-[12px] sm:hidden">
          {weeks.map((week) => {
            const inMonth = week.filter((d) => d.startsWith(month))
            const wk = inMonth.map((d) => days.get(d)).filter((x): x is Day => !!x && x.closed.length > 0)
            const weekR = round(wk.reduce((s, x) => s + x.r, 0))
            const n = wk.reduce((s, x) => s + x.closed.length, 0)
            return (
              <li key={week[0]} className="flex items-center gap-2 px-3 py-2">
                <span className="text-muted">
                  {t('cal.week')} {Number(inMonth[0].slice(8))}–{Number(inMonth[inMonth.length - 1].slice(8))}
                </span>
                {n > 0 ? (
                  <>
                    <span className="ml-auto text-faint">{t('cal.trades', { n })}</span>
                    <span className={clsx('num w-14 text-right font-medium', tone(weekR))}>{fmtR(weekR)}</span>
                  </>
                ) : (
                  <span className="ml-auto text-faint">—</span>
                )}
              </li>
            )
          })}
        </ul>
        <p className="mt-3 text-center text-[11px] text-faint">{t('cal.hint')}</p>
      </section>

      {selected && sel && (
        <section className="anim-fade rounded-xl border border-line bg-surface">
          <header className="flex items-center justify-between px-4 pt-4 pb-2 sm:px-5">
            <h3 className="text-[13px] font-medium">{fmtDate(selected, lang, true).replace(/\s?г\.$/, '')}</h3>
            {sel.closed.length > 0 && <span className={clsx('num text-[13px] font-medium', tone(sel.r))}>{fmtR(sel.r)}</span>}
          </header>
          <table className="w-full text-[13px]">
            <tbody>
              {selTrades.map((x) => (
                <tr key={x.id} onClick={() => setEditing(x)} className="cursor-pointer border-t border-line/60 hover:bg-raised/60">
                  <td className="num w-px py-2 pr-3 pl-4 text-faint sm:pr-4 sm:pl-5">{x.n}</td>
                  <td className="w-px py-2 pr-4 font-medium whitespace-nowrap">
                    {x.symbol}
                    {isMistake(x) && <span className="ml-2 inline-block size-1.5 rounded-full bg-neg align-middle" title={t('mistakes.one')} />}
                  </td>
                  <td className="w-px py-2 pr-4 whitespace-nowrap text-muted max-sm:hidden">
                    {x.direction ? <>{x.direction === 'long' ? '↗' : '↘'} {t(`dir.${x.direction}`)}</> : <span className="text-faint">—</span>}
                  </td>
                  <td className="w-px py-2 pr-4">
                    <ResultBadge result={x.result} />
                  </td>
                  <td className="max-w-0 truncate py-2 pr-4 text-muted">{x.notes.split('\n')[0] || x.setups.join(', ')}</td>
                  <td className={clsx('num w-px py-2 pr-4 text-right sm:pr-5 whitespace-nowrap', x.result === 'missed' ? 'text-warn' : tone(x.rr))}>
                    {x.result === 'missed' ? fmtR(x.potential_rr) : fmtR(x.rr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {editing && <TradeDrawer trade={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
