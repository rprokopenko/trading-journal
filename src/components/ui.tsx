import clsx from 'clsx'
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'dangerSolid'
  size?: 'sm' | 'md'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'ghost', size = 'md', className, ...props }, ref) {
  return (
    <button
      ref={ref}
      {...props}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-[color,background-color,opacity,transform] duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none',
        size === 'sm' ? 'h-7 px-2.5 text-[13px]' : 'h-8 px-3 text-[13px]',
        variant === 'primary' && 'bg-accent text-accent-fg hover:opacity-90',
        variant === 'ghost' && 'text-muted hover:text-fg hover:bg-raised',
        variant === 'outline' && 'border border-line text-fg hover:bg-raised',
        variant === 'danger' && 'text-neg hover:bg-neg/10',
        variant === 'dangerSolid' && 'bg-neg text-white hover:opacity-90',
        className,
      )}
    />
  )
})

/** Stable, muted hue per tag so the same setup always reads the same. */
export function tagHue(name: string) {
  let h = 0
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 360
}

export function Tag({ name, onRemove, className }: { name: string; onRemove?: () => void; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex max-w-full items-center gap-1.5 rounded-[5px] border border-line bg-raised px-1.5 py-[1px] text-[12px] leading-5 text-fg/85',
        className,
      )}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: `oklch(0.7 0.11 ${tagHue(name)})` }} />
      <span className="truncate">{name}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} className="-mr-0.5 text-faint hover:text-fg" aria-label={`Remove ${name}`}>
          ×
        </button>
      )}
    </span>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange(v: T): void
  size?: 'sm' | 'md'
}) {
  return (
    <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={clsx(
            'rounded-[5px] px-2.5 font-medium transition-colors',
            size === 'sm' ? 'h-6 text-[12px]' : 'h-7 text-[13px]',
            value === o.value ? 'bg-raised text-fg shadow-[inset_0_0_0_1px_var(--line-strong)]' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Menu({ trigger, children }: { trigger: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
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
  return (
    <div ref={ref} className="relative">
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div className="anim-fade absolute right-0 z-30 mt-1 min-w-48 rounded-lg border border-line bg-surface p-1 shadow-xl shadow-black/20">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ onClick, children, danger }: { onClick(): void; children: ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-raised',
        danger ? 'text-neg' : 'text-fg',
      )}
    >
      {children}
    </button>
  )
}

export function Card({ title, sub, action, children, className }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('min-w-0 rounded-xl border border-line bg-surface', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
          <div>
            <h2 className="text-[13px] font-medium text-fg">{title}</h2>
            {sub && <p className="mt-0.5 text-[12px] text-muted">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Toast({ message, onDone }: { message: string | null; onDone(): void }) {
  useEffect(() => {
    if (!message) return
    const id = setTimeout(onDone, 3200)
    return () => clearTimeout(id)
  }, [message, onDone])
  if (!message) return null
  return (
    <div className="anim-fade fixed bottom-20 left-1/2 z-50 sm:bottom-5 -translate-x-1/2 rounded-lg border border-line bg-raised px-3.5 py-2 text-[13px] shadow-lg">
      {message}
    </div>
  )
}
