import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { usePrefs } from '../state'
import { isoDate, PRESETS, type Range } from '../lib/period'

const parse = (s: string) => new Date(`${s}T00:00:00`)
const noYearSuffix = (s: string) => s.replace(/\s?г\.$/, '')

/** Period filter: quick presets on the left, a range calendar on the right. */
export function PeriodPicker({
  range,
  from,
  to,
  latest,
  onChange,
}: {
  range: Range
  from: string | null
  to: string | null
  /** Day the calendar opens at when no range is set; today by default. */
  latest?: string | null
  onChange(range: Range, from: string | null, to: string | null): void
}) {
  const { t, lang } = usePrefs()
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const today = isoDate(new Date())
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<string | null>(null) // first click of a new range
  const [hover, setHover] = useState<string | null>(null)
  const [month, setMonth] = useState(today.slice(0, 7))
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const short = (d: string, year: boolean) =>
    noYearSuffix(parse(d).toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }))
  const span = (a: string, b: string) => (a === b ? short(a, true) : `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`)

  const label = range === 'custom' && from && to ? span(from, to) : t(`filter.${range === 'custom' ? 'all' : range}`)

  const toggle = () => {
    setAnchor(null)
    setHover(null)
    setMonth((range === 'custom' && to ? to : (latest ?? today)).slice(0, 7))
    setOpen((o) => !o)
  }

  const days = useMemo(() => {
    const first = parse(`${month}-01`)
    const offset = (first.getDay() + 6) % 7
    return Array.from({ length: 42 }, (_, i) => isoDate(new Date(first.getFullYear(), first.getMonth(), 1 - offset + i)))
  }, [month])
  const weekdays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).replace('.', '')),
    [locale],
  )
  const shift = (n: number) => {
    const d = parse(`${month}-01`)
    setMonth(isoDate(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7))
  }

  // What the grid highlights: the range being picked, else the applied custom range.
  const [lo, hi] = anchor
    ? [anchor, hover ?? anchor].sort()
    : range === 'custom' && from && to
      ? [from, to]
      : [null, null]

  const clickDay = (d: string) => {
    if (!anchor) {
      setAnchor(d)
      return
    }
    const [a, b] = [anchor, d].sort()
    onChange('custom', a, b)
    setAnchor(null)
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={clsx(
          'flex h-8 items-center gap-2 rounded-md border bg-surface pr-2 pl-2.5 text-[13px] transition-colors',
          open ? 'border-line-strong' : 'border-line hover:border-line-strong',
        )}
      >
        {range === 'custom' && <CalendarDays size={13} className="text-muted" />}
        <span className="num whitespace-nowrap">{label}</span>
        <ChevronDown size={13} className={clsx('text-faint transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div role="dialog" className="anim-fade absolute left-0 z-30 mt-1 flex rounded-xl border border-line bg-surface shadow-xl shadow-black/30 max-sm:flex-col">
          <div className="flex w-44 flex-col gap-0.5 border-line p-1.5 sm:border-r max-sm:w-full max-sm:border-b">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => (onChange(p, null, null), setOpen(false))}
                className={clsx(
                  'flex items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-raised',
                  range === p ? 'text-fg' : 'text-muted',
                )}
              >
                {t(`filter.${p}`)}
                {range === p && <Check size={13} />}
              </button>
            ))}
          </div>

          <div className="w-[272px] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex"><button type="button" onClick={() => shift(-12)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Previous year" title={t('date.prevYear')}>
                  <ChevronsLeft size={15} />
                </button><button type="button" onClick={() => shift(-1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Previous month">
                <ChevronLeft size={15} />
              </button></div>
              <div className="text-[13px] font-medium capitalize">
                {noYearSuffix(parse(`${month}-01`).toLocaleDateString(locale, { month: 'long', year: 'numeric' }))}
              </div>
              <div className="flex"><button type="button" onClick={() => shift(1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Next month">
                <ChevronRight size={15} />
              </button><button type="button" onClick={() => shift(12)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Next year" title={t('date.nextYear')}>
                  <ChevronsRight size={15} />
                </button></div>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] text-faint capitalize">
              {weekdays.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-0.5" onMouseLeave={() => setHover(null)}>
              {days.map((d) => {
                const inMonth = d.startsWith(month)
                const edge = d === lo || d === hi
                const inside = !!lo && !!hi && d > lo && d < hi
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => clickDay(d)}
                    onMouseEnter={() => anchor && setHover(d)}
                    className={clsx(
                      'num relative h-8 text-[12px] transition-colors',
                      edge
                        ? 'rounded-md bg-accent font-medium text-accent-fg'
                        : inside
                          ? 'bg-fg/10 text-fg'
                          : clsx('rounded-md hover:bg-raised', inMonth ? 'text-fg/90' : 'text-faint/60'),
                    )}
                  >
                    {Number(d.slice(8))}
                    {d === today && !edge && <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />}
                  </button>
                )
              })}
            </div>
            <div className="num mt-2 border-t border-line pt-2 text-center text-[12px] text-muted">
              {anchor ? t('filter.pickEnd') : range === 'custom' && from && to ? span(from, to) : t('filter.pickStart')}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
