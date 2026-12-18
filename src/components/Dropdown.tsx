import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Check, ChevronDown } from 'lucide-react'

export interface Option<T extends string> {
  value: T
  label: ReactNode
}

export function useOutside(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, ref, close])
}

const panel = 'anim-fade absolute z-30 mt-1 max-h-72 min-w-full overflow-auto rounded-lg border border-line bg-surface p-1 shadow-xl shadow-black/25'
const item = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] whitespace-nowrap'

/** A listbox select, styled like the rest of the app instead of the OS menu. */
export function Dropdown<T extends string>({ value, options, onChange, className }: { value: T; options: Option<T>[]; onChange(v: T): void; className?: string }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const listId = useId()
  const current = options.find((o) => o.value === value) ?? options[0]
  useOutside(open, ref, () => setOpen(false))

  const openList = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const pick = (i: number) => {
    onChange(options[i].value)
    setOpen(false)
  }

  return (
    <div ref={ref} className={clsx('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            openList()
          } else if (open) {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, options.length - 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)))
            else if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), pick(active))
            else if (e.key === 'Escape' || e.key === 'Tab') setOpen(false)
          }
        }}
        className={clsx(
          'flex h-8 items-center gap-2 rounded-md border bg-surface pr-2 pl-2.5 text-[13px] transition-colors',
          open ? 'border-line-strong' : 'border-line hover:border-line-strong',
        )}
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown size={13} className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={listId} role="listbox" className={panel}>
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
              className={clsx(item, i === active && 'bg-raised')}
            >
              <span className="flex-1">{o.label}</span>
              <Check size={13} className={clsx('text-muted', o.value !== value && 'invisible')} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Free-text input with a styled suggestion list (replaces <datalist>). */
export function Combobox({
  value,
  onChange,
  suggestions,
  inputClassName,
  ...rest
}: {
  value: string
  onChange(v: string): void
  suggestions: string[]
  inputClassName?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)
  useOutside(open, ref, () => setOpen(false))

  const options = useMemo(() => {
    const q = value.trim().toLowerCase()
    return suggestions.filter((s) => s.toLowerCase() !== q && (!q || s.toLowerCase().includes(q))).slice(0, 8)
  }, [value, suggestions])

  return (
    <div ref={ref} className="relative">
      <input
        {...rest}
        value={value}
        onFocus={(e) => (e.target.select(), setOpen(true))}
        onChange={(e) => (onChange(e.target.value), setOpen(true), setActive(-1))}
        onKeyDown={(e) => {
          if (!open || !options.length) return
          if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(a + 1, options.length - 1)))
          else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(a - 1, -1)))
          else if (e.key === 'Enter' && active >= 0) (e.preventDefault(), onChange(options[active]), setOpen(false))
          else if (e.key === 'Escape') (e.stopPropagation(), setOpen(false))
          else if (e.key === 'Tab') setOpen(false)
        }}
        className={inputClassName}
        autoComplete="off"
      />
      {open && options.length > 0 && (
        <div role="listbox" className={panel}>
          {options.map((o, i) => (
            <button
              key={o}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => (e.preventDefault(), onChange(o), setOpen(false))}
              onMouseEnter={() => setActive(i)}
              className={clsx(item, 'font-medium', i === active && 'bg-raised')}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Checkbox list with search, for picking several values (e.g. setups to compare). */
export function MultiSelect({
  options,
  value,
  onChange,
  label,
  searchPlaceholder,
  clearLabel,
  renderOption,
  onClear,
  showClear,
}: {
  options: string[]
  value: string[]
  onChange(v: string[]): void
  label: ReactNode
  searchPlaceholder: string
  clearLabel: string
  renderOption?: (o: string) => ReactNode
  /** Replaces the default "untick everything" at the bottom of the list. */
  onClear?: () => void
  showClear?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useOutside(open, ref, () => setOpen(false))
  const shown = options.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (setOpen((x) => !x), setQ(''))}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className={clsx(
          'flex h-8 items-center gap-2 rounded-md border bg-surface pr-2 pl-2.5 text-[13px] transition-colors',
          open ? 'border-line-strong' : 'border-line hover:border-line-strong',
        )}
      >
        <span className="whitespace-nowrap">{label}</span>
        <ChevronDown size={13} className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className={clsx(panel, 'w-72 max-h-none p-0')}>
          <div className="border-b border-line p-1.5">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
              placeholder={searchPlaceholder}
              className="h-7 w-full rounded-md bg-raised px-2 text-[13px] placeholder:text-faint focus:outline-none focus-visible:outline-none"
            />
          </div>
          <div role="listbox" aria-multiselectable className="max-h-64 overflow-auto p-1">
            {shown.map((o) => {
              const on = value.includes(o)
              return (
                <button key={o} type="button" role="option" aria-selected={on} onClick={() => toggle(o)} className={clsx(item, 'hover:bg-raised')}>
                  <span
                    className={clsx(
                      'grid size-4 shrink-0 place-items-center rounded-[4px] border',
                      on ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
                    )}
                  >
                    {on && <Check size={11} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{renderOption ? renderOption(o) : o}</span>
                </button>
              )
            })}
          </div>
          {(showClear ?? value.length > 0) && (
            <div className="border-t border-line p-1">
              <button type="button" onClick={() => (onClear ? onClear() : onChange([]))} className={clsx(item, 'text-muted hover:bg-raised hover:text-fg')}>
                {clearLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
