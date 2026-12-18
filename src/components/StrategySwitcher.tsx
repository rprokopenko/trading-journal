import { useCallback, useRef, useState, type FormEvent } from 'react'
import clsx from 'clsx'
import { Check, ChevronsUpDown, Pencil, Plus, Settings2, Trash2 } from 'lucide-react'
import { ALL, useJournal, usePrefs } from '../state'
import { useOutside } from './Dropdown'
import { useConfirm } from './Confirm'
import { LIMITS, type Strategy } from '../lib/types'
import { StrategySettingsDialog } from './StrategySettings'

const row = 'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]'
const iconBtn = 'grid size-6 place-items-center rounded text-faint hover:bg-surface hover:text-fg'

/** Picks the strategy the whole app is scoped to, and creates, renames or deletes strategies. */
export function StrategySwitcher() {
  const { t } = usePrefs()
  const { strategies, strategyId, setStrategyId, strategyCounts, addStrategy, renameStrategy, removeStrategy } = useJournal()
  const confirm = useConfirm()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [configuring, setConfiguring] = useState<Strategy | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  const close = useCallback(() => {
    setOpen(false)
    setEditing(null)
    setError(null)
  }, [])
  useOutside(open && editing === null, ref, close)

  const current = strategies.find((s) => s.id === strategyId)
  const total = Object.values(strategyCounts).reduce((a, b) => a + b, 0)

  const startEdit = (id: string | 'new', name = '') => {
    setEditing(id)
    setDraft(name)
    setError(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return setEditing(null)
    const clash = strategies.some((s) => s.id !== editing && s.name.toLowerCase() === name.toLowerCase())
    if (clash) return setError(t('strat.exists'))
    setBusy(true)
    try {
      if (editing === 'new') {
        await addStrategy(name)
        close()
      } else if (editing) {
        await renameStrategy(editing, name)
        setEditing(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string, name: string) => {
    const n = strategyCounts[id] ?? 0
    setOpen(false)
    const ok = await confirm({
      title: t('strat.removeTitle', { name }),
      body: t('strat.removeBody', { n }),
      confirmLabel: t('strat.remove'),
      danger: true,
    })
    if (ok) await removeStrategy(id)
  }

  const editor = (
    <form onSubmit={submit} className="px-1 py-1">
      <input
        autoFocus
        value={draft}
        maxLength={LIMITS.strategy}
        disabled={busy}
        onChange={(e) => (setDraft(e.target.value), setError(null))}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setEditing(null)
          }
        }}
        onBlur={() => !busy && !draft.trim() && setEditing(null)}
        placeholder={t('strat.namePlaceholder')}
        className="h-8 w-full rounded-md border border-line-strong bg-bg px-2 text-[13px] outline-none focus:border-fg/40"
      />
      {error && <p className="mt-1 px-1 text-[12px] text-neg">{error}</p>}
    </form>
  )

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-8 max-w-[220px] min-w-0 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-fg hover:bg-raised max-sm:max-w-[150px]"
      >
        <span className="truncate">{current ? current.name : t('strat.all')}</span>
        <ChevronsUpDown size={13} className="shrink-0 text-faint" />
      </button>

      {open && (
        <div className="anim-fade absolute left-0 z-30 mt-1 w-72 max-w-[calc(100vw-24px)] rounded-xl border border-line bg-surface p-1 shadow-xl shadow-black/30">
          <div className="px-2 pt-1.5 pb-1 text-[11px] text-faint">{t('strat.label')}</div>
          <div role="listbox" className="max-h-80 overflow-auto">
            {strategies.length > 1 && (
              <>
                <button type="button" role="option" aria-selected={strategyId === ALL} onClick={() => (setStrategyId(ALL), close())} className={clsx(row, 'hover:bg-raised')}>
                  <Check size={14} className={clsx('shrink-0', strategyId === ALL ? 'text-fg' : 'invisible')} />
                  <span className="flex-1 truncate">{t('strat.all')}</span>
                  <span className="num text-[12px] text-faint">{total}</span>
                </button>
                <div className="mx-2 my-1 h-px bg-line" />
              </>
            )}
            {strategies.map((s) =>
              editing === s.id ? (
                <div key={s.id}>{editor}</div>
              ) : (
                <div key={s.id} role="option" aria-selected={strategyId === s.id} className={clsx(row, 'hover:bg-raised')}>
                  <button type="button" onClick={() => (setStrategyId(s.id), close())} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <Check size={14} className={clsx('shrink-0', strategyId === s.id ? 'text-fg' : 'invisible')} />
                    <span className="flex-1 truncate">{s.name}</span>
                    <span className="num text-[12px] text-faint group-hover:hidden [@media(hover:none)]:hidden">{strategyCounts[s.id] ?? 0}</span>
                  </button>
                  <span className="hidden items-center group-hover:flex [@media(hover:none)]:flex">
                    <button type="button" onClick={() => (setConfiguring(s), close())} className={iconBtn} aria-label={t('strat.settings')} title={t('strat.settings')}>
                      <Settings2 size={12} />
                    </button>
                    <button type="button" onClick={() => startEdit(s.id, s.name)} className={iconBtn} aria-label={t('strat.rename')} title={t('strat.rename')}>
                      <Pencil size={12} />
                    </button>
                    {strategies.length > 1 && (
                      <button type="button" onClick={() => remove(s.id, s.name)} className={clsx(iconBtn, 'hover:text-neg')} aria-label={t('strat.remove')} title={t('strat.remove')}>
                        <Trash2 size={12} />
                      </button>
                    )}
                  </span>
                </div>
              ),
            )}
          </div>
          <div className="mx-2 my-1 h-px bg-line" />
          {editing === 'new' ? (
            editor
          ) : (
            <button type="button" onClick={() => startEdit('new')} className={clsx(row, 'text-muted hover:bg-raised hover:text-fg')}>
              <Plus size={14} /> {t('strat.new')}
            </button>
          )}
        </div>
      )}
      {configuring && <StrategySettingsDialog strategy={configuring} onClose={() => setConfiguring(null)} />}
    </div>
  )
}
