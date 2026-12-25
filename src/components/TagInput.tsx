import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { Tag } from './ui'

export interface TagManager {
  /** How many trades of the open strategy use each value. Only those can be renamed or deleted here. */
  counts: Record<string, number>
  rename(from: string, to: string): Promise<void> | void
  remove(name: string): Promise<void> | void
  labels: { rename: string; remove: string; create: string; empty: string }
}

/**
 * Tag picker: type to add a new value, pick from the list to toggle one.
 * With `manage`, each value in the list can be renamed or deleted everywhere.
 */
export default function TagInput({
  value,
  onChange,
  suggestions,
  placeholder,
  manage,
}: {
  value: string[]
  onChange(v: string[]): void
  suggestions: string[]
  placeholder: string
  manage?: TagManager
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [editing, setEditing] = useState<{ from: string; to: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Close on outside click; the confirm modal lives outside, so it closes the list too.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) (setOpen(false), setEditing(null))
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const q = text.trim().toLowerCase()
  const options = useMemo(
    () => suggestions.filter((s) => (manage ? true : !value.includes(s)) && (!q || s.toLowerCase().includes(q))),
    [q, suggestions, value, manage],
  )
  const canCreate = !!q && !suggestions.some((s) => s.toLowerCase() === q) && !value.some((s) => s.toLowerCase() === q)

  const has = (tag: string) => value.some((x) => x.toLowerCase() === tag.toLowerCase())
  const add = (tag: string) => {
    const v = tag.trim()
    if (v && !has(v)) onChange([...value, v])
    setText('')
    setActive(-1)
  }
  const toggle = (tag: string) => (value.includes(tag) ? onChange(value.filter((x) => x !== tag)) : add(tag))

  const commitRename = async () => {
    if (!editing || !manage) return
    const to = editing.to.trim()
    if (!to || to === editing.from) return setEditing(null)
    setBusy(true)
    try {
      await manage.rename(editing.from, to)
    } finally {
      setBusy(false)
      setEditing(null)
    }
  }

  const iconBtn = 'grid size-6 shrink-0 place-items-center rounded text-faint hover:bg-bg hover:text-fg'

  return (
    <div ref={rootRef} className="relative">
      <div
        onClick={() => inputRef.current?.focus()}
        className={clsx(
          'flex min-h-9 flex-wrap items-center gap-1 rounded-md border bg-bg px-1.5 py-1 transition-colors',
          open ? 'border-line-strong' : 'border-line',
        )}
      >
        {value.map((tag) => (
          <Tag key={tag} name={tag} onRemove={() => onChange(value.filter((x) => x !== tag))} />
        ))}
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => (setText(e.target.value), setActive(-1), setOpen(true))}
          onFocus={() => setOpen(true)}
          onBlur={(e) => {
            if (!rootRef.current?.contains(e.relatedTarget as Node)) setTimeout(() => setOpen(false), 120)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              const exact = suggestions.find((x) => x.toLowerCase() === q)
              if (active >= 0 && options[active]) toggle(options[active])
              else if (text.trim()) add(exact ?? text)
            } else if (e.key === 'Backspace' && !text && value.length) {
              onChange(value.slice(0, -1))
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setActive((a) => Math.min(a + 1, options.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, -1))
            } else if (e.key === 'Escape' && open) {
              e.preventDefault()
              setOpen(false)
            }
          }}
          maxLength={80}
          placeholder={value.length ? '' : placeholder}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] placeholder:text-faint focus:outline-none focus-visible:outline-none"
        />
      </div>

      {open && (options.length > 0 || canCreate || (manage && !suggestions.length)) && (
        <div className="anim-fade absolute inset-x-0 z-10 mt-1 max-h-64 overflow-auto rounded-lg border border-line bg-surface p-1 shadow-xl shadow-black/20">
          {canCreate && (
            <button
              type="button"
              onMouseDown={(e) => (e.preventDefault(), add(text))}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-[13px] text-muted hover:bg-raised hover:text-fg"
            >
              <Plus size={13} className="shrink-0" />
              <span className="truncate">
                {manage?.labels.create ?? '+'} <span className="text-fg">«{text.trim()}»</span>
              </span>
            </button>
          )}
          {manage && !suggestions.length && !canCreate && <p className="px-2 py-1.5 text-[12px] text-faint">{manage.labels.empty}</p>}
          {options.map((o, i) => {
            const on = value.includes(o)
            if (editing?.from === o)
              return (
                <div key={o} className="flex items-center gap-1 rounded-md bg-raised px-1 py-0.5">
                  <input
                    autoFocus
                    maxLength={80}
                    value={editing.to}
                    disabled={busy}
                    onChange={(e) => setEditing({ from: o, to: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.preventDefault(), commitRename())
                      if (e.key === 'Escape') (e.preventDefault(), setEditing(null))
                    }}
                    className="h-7 min-w-0 flex-1 rounded border border-line-strong bg-bg px-2 text-[13px] focus:outline-none focus-visible:outline-none"
                  />
                  <button type="button" aria-label={manage?.labels.rename} disabled={busy} onClick={commitRename} className={iconBtn}>
                    <Check size={13} />
                  </button>
                </div>
              )
            return (
              <div
                key={o}
                onMouseEnter={() => setActive(i)}
                className={clsx('group flex items-center gap-1 rounded-md pr-1', i === active && 'bg-raised')}
              >
                <button
                  type="button"
                  onMouseDown={(e) => (e.preventDefault(), toggle(o))}
                  className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1 text-left"
                >
                  {manage && (
                    <span
                      className={clsx(
                        'grid size-4 shrink-0 place-items-center rounded-[4px] border',
                        on ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
                      )}
                    >
                      {on && <Check size={11} strokeWidth={3} />}
                    </span>
                  )}
                  <Tag name={o} />
                  {manage && <span className="num ml-auto pl-2 text-[11px] text-faint">{manage.counts[o]}</span>}
                </button>
                {!!manage?.counts[o] && (
                  <span className="flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                    <button
                      type="button"
                      aria-label={manage.labels.rename}
                      title={manage.labels.rename}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setEditing({ from: o, to: o })}
                      className={iconBtn}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label={manage.labels.remove}
                      title={manage.labels.remove}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => manage.remove(o)}
                      className={clsx(iconBtn, 'hover:text-neg')}
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
