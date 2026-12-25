import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { usePrefs } from '../state'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string) => new Date(`${s}T00:00:00`)
const addDays = (s: string, n: number) => {
  const d = parse(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}

/** Calendar popover for YYYY-MM-DD values; weeks start on Monday. */
export function DatePicker({
  value,
  onChange,
  min,
  start,
  align = 'left',
  className,
}: {
  value: string | null
  onChange(v: string | null): void
  min?: string | null
  /** Day an empty picker opens at; the earliest allowed day, then today, when left out. */
  start?: string | null
  align?: 'left' | 'right'
  className?: string
}) {
  const { lang, t } = usePrefs()
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const today = iso(new Date())
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(value ?? today) // keyboard focus day
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const month = cursor.slice(0, 7)
  const days = useMemo(() => {
    const first = parse(`${month}-01`)
    const offset = (first.getDay() + 6) % 7
    const start = iso(new Date(first.getFullYear(), first.getMonth(), 1 - offset))
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [month])
  const weekdays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).replace('.', '')),
    [locale],
  )
  const title = parse(`${month}-01`).toLocaleDateString(locale, { month: 'long', year: 'numeric' }).replace(/\s?г\.$/, '')
  const disabled = (d: string) => !!min && d < min

  const toggle = () => {
    setCursor(value ?? start ?? min ?? today)
    setOpen((o) => !o)
  }
  const pick = (d: string | null) => {
    onChange(d)
    setOpen(false)
    triggerRef.current?.focus()
  }
  const shiftMonth = (n: number) => {
    const d = parse(cursor)
    const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    setCursor(iso(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last))))
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown') (e.preventDefault(), toggle())
      return
    }
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in moves) {
      e.preventDefault()
      setCursor((c) => addDays(c, moves[e.key]))
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      shiftMonth(e.key === 'PageUp' ? -1 : 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!disabled(cursor)) pick(cursor)
    } else if (e.key === 'Escape') {
      e.stopPropagation() // keep the drawer open
      setOpen(false)
    }
  }

  return (
    <div ref={ref} className={clsx('relative', className)} onKeyDown={onKey}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={clsx(
          'flex h-9 w-full items-center gap-2 rounded-md border bg-bg px-2.5 text-left text-[13px] transition-colors',
          open ? 'border-line-strong' : 'border-line hover:border-line-strong',
        )}
      >
        <span className={clsx('num flex-1 truncate', !value && 'text-faint')}>
          {value ? parse(value).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\s?г\.$/, '') : '—'}
        </span>
        <CalendarDays size={14} className="shrink-0 text-faint" />
      </button>

      {open && (
        <div
          role="dialog"
          className={clsx(
            'anim-fade absolute z-30 mt-1 w-[272px] rounded-xl border border-line bg-surface p-3 shadow-xl shadow-black/30',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex"><button type="button" onClick={() => shiftMonth(-12)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Previous year" title={t('date.prevYear')}>
                  <ChevronsLeft size={15} />
                </button><button type="button" onClick={() => shiftMonth(-1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Previous month">
              <ChevronLeft size={15} />
            </button></div>
            <div className="text-[13px] font-medium capitalize">{title}</div>
            <div className="flex"><button type="button" onClick={() => shiftMonth(1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Next month">
              <ChevronRight size={15} />
            </button><button type="button" onClick={() => shiftMonth(12)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Next year" title={t('date.nextYear')}>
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
          <div role="grid" className="grid grid-cols-7 gap-0.5">
            {days.map((d) => {
              const inMonth = d.startsWith(month)
              const selected = d === value
              const off = disabled(d)
              return (
                <button
                  key={d}
                  type="button"
                  disabled={off}
                  onClick={() => pick(d)}
                  // The cursor decides which month is shown: days of the neighbouring months must not move it on hover.
                  onMouseEnter={() => inMonth && setCursor(d)}
                  aria-pressed={selected}
                  className={clsx(
                    'num relative h-8 rounded-md text-[12px] transition-colors',
                    selected
                      ? 'bg-accent font-medium text-accent-fg'
                      : d === cursor
                        ? 'bg-raised text-fg'
                        : inMonth
                          ? 'text-fg/90 hover:bg-raised'
                          : 'text-faint/60 hover:bg-raised',
                    off && 'pointer-events-none opacity-25',
                  )}
                >
                  {Number(d.slice(8))}
                  {d === today && !selected && <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
            <button type="button" onClick={() => pick(null)} className="rounded-md px-2 py-1 text-[12px] text-muted hover:bg-raised hover:text-fg">
              {t('date.clear')}
            </button>
            <button
              type="button"
              disabled={disabled(today)}
              onClick={() => pick(today)}
              className="rounded-md px-2 py-1 text-[12px] font-medium text-fg hover:bg-raised disabled:opacity-40"
            >
              {t('date.today')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
