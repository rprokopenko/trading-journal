import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { ImagePlus, Loader2, Trash2, X } from 'lucide-react'
import { ALL, useJournal, usePrefs, type TagField } from '../state'
import { emptyTrade, LIMITS, RESULTS, type Direction, type NumberedTrade, type Result, type Trade, type TradeInput } from '../lib/types'
import { distinctValues } from '../lib/stats'
import { Button, Segmented } from './ui'
import TagInput, { type TagManager } from './TagInput'
import Lightbox from './Lightbox'
import { useConfirm } from './Confirm'
import { Combobox, Dropdown } from './Dropdown'
import { prefersReducedMotion } from '../lib/motion'
import { DatePicker } from './DatePicker'

const inputCls =
  'h-9 w-full rounded-md border border-line bg-bg px-2.5 text-[13px] placeholder:text-faint hover:border-line-strong focus:border-line-strong focus:outline-none'

function Field({ label, hint, children, className, as = 'label' }: { label: string; hint?: string; children: ReactNode; className?: string; as?: 'label' | 'div' }) {
  const Tag = as
  return (
    <Tag className={clsx('block', className)}>
      <span className="mb-1.5 flex items-baseline justify-between text-[12px] text-muted">
        {label}
        {hint && <span className="text-[11px] text-faint max-sm:hidden">{hint}</span>}
      </span>
      {children}
    </Tag>
  )
}

const numOrNull = (s: string) => {
  const v = s.replace(',', '.').replace('\u2212', '-').trim()
  if (v === '' || v === '-') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Values used in the open strategy, most used first, then the ones only other strategies use. */
function suggest(own: Trade[], all: Trade[], pick: (t: Trade) => string[]) {
  const mine = distinctValues(own, pick)
  const seen = new Set(mine.map((v) => v.toLowerCase()))
  return [...mine, ...distinctValues(all, pick).filter((v) => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))]
}

/** The realised R a result implies, used to pre-fill the field. */
function impliedR(result: Result, potential: number | null): number | null {
  if (result === 'loss') return -1
  if (result === 'breakeven') return 0
  if (result === 'take') return potential
  return null
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export default function TradeDrawer({ trade, onClose }: { trade: NumberedTrade | null; onClose(): void }) {
  const { t } = usePrefs()
  const { repo, readOnly, space, trades, allTrades, save, remove, retag, strategies, strategyId } = useJournal()
  const confirm = useConfirm()
  const initial = useMemo<TradeInput>(() => {
    if (!trade) {
      const last = trades[trades.length - 1]
      // New trades go into the open strategy (the first one in the "all" view).
      const strategy_id = strategyId !== ALL ? strategyId : (strategies[0]?.id ?? '')
      // A backtest moves through the past, so carry on from the trade entered last instead of today.
      // Imported trades share a created_at; the latest of them by date wins.
      const entered = trades.reduce<NumberedTrade | undefined>((a, b) => (a && a.created_at > b.created_at ? a : b), undefined)
      const date = entered?.closed_at ?? entered?.opened_at
      const from = space === 'backtest' && date ? { opened_at: date } : {}
      return emptyTrade({ symbol: last?.symbol ?? '', strategy_id, ...from })
    }
    const { id: _id, created_at: _c, n: _n, ...rest } = trade
    return rest
  }, [trade, trades, strategyId, strategies, space])

  const [form, setForm] = useState<TradeInput>(initial)
  const [rrText, setRrText] = useState(initial.rr?.toString() ?? '')
  const [potText, setPotText] = useState(initial.potential_rr?.toString() ?? '')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [uploading, setUploading] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const uploadedHere = useRef<string[]>([])
  const shotCount = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)

  shotCount.current = form.screenshots.length

  const set = <K extends keyof TradeInput>(k: K, v: TradeInput[K]) => setForm((f) => ({ ...f, [k]: v }))
  // Baseline for "unsaved changes": a rename/delete across trades also updates this trade in storage.
  const [base, setBase] = useState<TradeInput>(initial)
  const dirty = JSON.stringify(form) !== JSON.stringify(base)

  const symbols = useMemo(() => suggest(trades, allTrades, (x) => [x.symbol]), [trades, allTrades])
  const setupSuggestions = useMemo(() => suggest(trades, allTrades, (x) => x.setups), [trades, allTrades])
  const moveSuggestions = useMemo(() => {
    const used = suggest(trades, allTrades, (x) => x.move_types)
    return used.length ? used : ['Trend', 'Range']
  }, [trades, allTrades])

  const manager = (field: TagField): TagManager => {
    const counts: Record<string, number> = {}
    for (const x of trades) for (const v of x[field]) counts[v] = (counts[v] ?? 0) + 1
    const swap = (list: string[], from: string, to: string | null) => {
      const out: string[] = []
      for (const v of list) {
        const nv = v === from ? to : v
        if (nv && !out.some((x) => x.toLowerCase() === nv.toLowerCase())) out.push(nv)
      }
      return out
    }
    const apply = (from: string, to: string | null) => {
      setForm((f) => ({ ...f, [field]: swap(f[field], from, to) }))
      if (trade) setBase((b) => ({ ...b, [field]: swap(b[field], from, to) }))
    }
    return {
      counts,
      labels: { rename: t('tags.rename'), remove: t('tags.remove'), create: t('tags.create'), empty: t('tags.empty') },
      async rename(from, to) {
        await retag(field, from, to)
        apply(from, to)
      },
      async remove(name) {
        const n = counts[name] ?? 0
        const ok = await confirm({
          title: t('tags.removeTitle', { name }),
          body: n ? t('tags.removeBody', { n }) : undefined,
          confirmLabel: t('tags.remove'),
          danger: true,
        })
        if (!ok) return
        await retag(field, name, null)
        apply(name, null)
      },
    }
  }

  // Resolve screenshot URLs (signed URLs in the cloud, blob URLs in the demo).
  useEffect(() => {
    const missing = form.screenshots.filter((p) => !urls[p])
    if (!missing.length) return
    repo.screenshotUrls(missing).then((u) => setUrls((prev) => ({ ...prev, ...u })), () => {})
  }, [form.screenshots, repo, urls])

  const upload = useCallback(
    async (files: File[]) => {
      // Same types and size the storage bucket accepts; anything else would only fail on upload.
      // Originals can be big: they are compressed before upload. The 10 MB bucket cap applies to the result.
      const ok = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= 40 * 1024 * 1024)
      if (ok.length < files.filter((f) => f.type.startsWith('image/')).length) setError(t('form.imageRejected'))
      const images = ok.slice(0, Math.max(0, LIMITS.screenshots - shotCount.current))
      if (!images.length) return
      setUploading((n) => n + images.length)
      setError(null)
      for (const file of images) {
        try {
          const path = await repo.uploadScreenshot(file)
          uploadedHere.current.push(path)
          setUrls((u) => ({ ...u, [path]: URL.createObjectURL(file) }))
          setForm((f) => ({ ...f, screenshots: [...f.screenshots, path] }))
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        } finally {
          setUploading((n) => n - 1)
        }
      }
    },
    [repo, t],
  )

  // Let the panel slide away before it unmounts.
  const [leaving, setLeaving] = useState(false)
  const finish = useCallback(() => {
    setLeaving(true)
    setTimeout(onClose, prefersReducedMotion() ? 0 : 160)
  }, [onClose])

  const close = useCallback(
    async (force = false) => {
      if (!force && dirty && !(await confirm({ title: t('form.discardTitle'), body: t('form.discardBody'), confirmLabel: t('form.discard'), danger: true })))
        return
      // Drop screenshots uploaded in this session that never got saved.
      if (!force) repo.removeScreenshots(uploadedHere.current).catch(() => {})
      finish()
    },
    [dirty, finish, repo, confirm, t],
  )

  const submit = useCallback(async () => {
    setSaving(true)
    setError(null)
    try {
      const input = { ...form, symbol: form.symbol.trim().toUpperCase() }
      await save(input, trade?.id)
      const dropped = initial.screenshots.filter((p) => !form.screenshots.includes(p))
      const orphaned = uploadedHere.current.filter((p) => !form.screenshots.includes(p))
      repo.removeScreenshots([...dropped, ...orphaned]).catch(() => {})
      close(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }, [form, save, trade, initial, repo, close])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (viewer !== null) return
      // An open tag list handles its own Escape first (and marks it handled).
      if (e.key === 'Escape' && !e.defaultPrevented) close()
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        submit()
      }
    }
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.some((f) => f.type.startsWith('image/'))) {
        e.preventDefault()
        upload(files)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [close, submit, upload, viewer])

  const changeResult = (result: Result) => {
    const wasImplied = form.rr === impliedR(form.result, form.potential_rr) || form.rr === null
    const rr = wasImplied ? impliedR(result, form.potential_rr) : form.rr
    setForm((f) => ({ ...f, result, rr }))
    setRrText(rr === null ? '' : String(rr))
  }

  const shotUrls = form.screenshots.map((p) => urls[p]).filter(Boolean)

  return (
    <div className={clsx('fixed inset-0 z-40 flex justify-end', leaving && 'pointer-events-none')}>
      <div className={clsx(leaving ? 'anim-leave-fade' : 'anim-fade', 'absolute inset-0 bg-black/40')} onClick={() => close()} />
      <form
        onSubmit={(e) => (e.preventDefault(), submit())}
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          upload([...e.dataTransfer.files])
        }}
        className={clsx(
          leaving ? 'anim-leave-slide' : 'anim-slide',
          'relative flex h-full w-full max-w-[600px] flex-col border-l border-line bg-surface shadow-2xl',
        )}
      >
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <h2 className="text-[14px] font-medium">{trade ? t('form.editTitle', { n: trade.n }) : t('form.newTitle')}</h2>
          <button type="button" onClick={() => close()} className="grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label={t('common.close')}>
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {strategies.length > 1 && (
            <Field label={t('strat.label')}>
              <Dropdown
                value={form.strategy_id}
                onChange={(v) => set('strategy_id', v)}
                options={strategies.map((s) => ({ value: s.id, label: s.name }))}
                className="w-full"
              />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label={t('form.symbol')} className="max-sm:col-span-2">
              <Combobox
                // Phones: don't throw the keyboard up the moment the form opens.
                autoFocus={!trade && matchMedia('(hover: hover)').matches}
                value={form.symbol}
                onChange={(v) => set('symbol', v.toUpperCase().slice(0, LIMITS.symbol))}
                suggestions={symbols}
                placeholder="EURUSD"
                inputClassName={clsx(inputCls, 'font-medium uppercase')}
              />
            </Field>
            <Field label={t('form.opened')} as="div">
              <DatePicker
                value={form.opened_at}
                start={initial.opened_at}
                onChange={(v) => setForm((f) => ({ ...f, opened_at: v, closed_at: v && f.closed_at && f.closed_at < v ? v : f.closed_at }))}
              />
            </Field>
            <Field label={t('form.closed')} as="div">
              <DatePicker value={form.closed_at} onChange={(v) => set('closed_at', v)} min={form.opened_at} align="right" />
            </Field>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-4">
            <div>
              <div className="mb-1.5 text-[12px] text-muted">
                {t('form.direction')} <span className="text-faint">· {t('form.optional')}</span>
              </div>
              {/* Optional: clicking the selected side again clears it. */}
              <Segmented<Direction | ''>
                value={form.direction ?? ''}
                onChange={(v) => set('direction', v === form.direction || !v ? null : v)}
                options={[
                  { value: 'long', label: `↗ ${t('dir.long')}` },
                  { value: 'short', label: `↘ ${t('dir.short')}` },
                ]}
              />
            </div>
            <div>
              <div className="mb-1.5 text-[12px] text-muted">{t('form.result')}</div>
              <Segmented value={form.result} onChange={changeResult} options={RESULTS.map((r) => ({ value: r, label: t(`res.${r}`) }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('form.potential')} hint={t('form.potentialHint')}>
              <input
                inputMode="decimal"
                value={potText}
                onChange={(e) => {
                  setPotText(e.target.value)
                  const potential = numOrNull(e.target.value)
                  setForm((f) => {
                    const followTake = f.result === 'take' && (f.rr === null || f.rr === f.potential_rr)
                    if (followTake) setRrText(potential === null ? '' : String(potential))
                    return { ...f, potential_rr: potential, rr: followTake ? potential : f.rr }
                  })
                }}
                placeholder="3"
                className={clsx(inputCls, 'num')}
              />
            </Field>
            <Field label={t('form.rr')} hint={t('form.rrHint')}>
              <input
                inputMode="decimal"
                value={rrText}
                onChange={(e) => (setRrText(e.target.value), set('rr', numOrNull(e.target.value)))}
                placeholder="−1"
                disabled={form.result === 'missed'}
                className={clsx(inputCls, 'num disabled:opacity-40')}
              />
            </Field>
          </div>

          <div>
            <div className="mb-1.5 text-[12px] text-muted">{t('form.move')}</div>
            <TagInput
              value={form.move_types}
              onChange={(v) => set('move_types', v)}
              suggestions={moveSuggestions}
              placeholder={t('form.tagPlaceholder')}
              manage={manager('move_types')}
            />
          </div>

          <div>
            <div className="mb-1.5 text-[12px] text-muted">{t('form.setups')}</div>
            <TagInput
              value={form.setups}
              onChange={(v) => set('setups', v)}
              suggestions={setupSuggestions}
              placeholder={t('form.tagPlaceholder')}
              manage={manager('setups')}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-[12px] text-muted">
              {t('form.screens')}
              {uploading > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Loader2 size={12} className="animate-spin" /> {t('form.uploading')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {form.screenshots.map((p) => (
                <div key={p} className="group relative aspect-[16/10] overflow-hidden rounded-md border border-line bg-raised">
                  {urls[p] && (
                    <img
                      src={urls[p]}
                      alt=""
                      className="size-full cursor-zoom-in object-cover"
                      onClick={() => setViewer(shotUrls.indexOf(urls[p]))}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => set('screenshots', form.screenshots.filter((x) => x !== p))}
                    className="absolute top-1 right-1 grid size-6 place-items-center rounded bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    aria-label="Remove screenshot"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={clsx(
                  'flex aspect-[16/10] flex-col items-center justify-center gap-1.5 rounded-md border border-dashed px-3 text-center text-[11px] leading-snug text-faint transition-colors hover:border-line-strong hover:text-muted',
                  form.screenshots.length === 0 && 'col-span-3 aspect-auto py-7',
                  dragging ? 'border-fg/50 bg-raised text-fg' : 'border-line-strong',
                )}
              >
                <ImagePlus size={16} />
                {form.screenshots.length === 0 ? (
                  <>
                    <span className="[@media(hover:none)]:hidden">{t('form.drop')}</span>
                    <span className="hidden [@media(hover:none)]:inline">{t('form.dropTouch')}</span>
                  </>
                ) : null}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                upload([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </div>

          <Field label={t('form.notes')}>
            <textarea
              maxLength={LIMITS.notes}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder={t('form.notesPlaceholder')}
              rows={6}
              className="w-full resize-y rounded-md border border-line bg-bg px-2.5 py-2 text-[13px] leading-relaxed placeholder:text-faint hover:border-line-strong focus:border-line-strong focus:outline-none"
            />
          </Field>

          {error && <p className="rounded-md border border-neg/30 bg-neg/5 px-3 py-2 text-[12px] text-neg">{error}</p>}
        </div>

        <footer className="flex h-16 shrink-0 items-center gap-2 border-t border-line px-5">
          {trade && (
            <Button
              type="button"
              variant="danger"
              onClick={async () => {
                const ok = await confirm({
                  title: t('form.deleteTitle', { n: trade.n }),
                  body: t('form.confirmDelete'),
                  confirmLabel: t('form.delete'),
                  danger: true,
                })
                if (!ok) return
                try {
                  await remove(trade)
                  finish()
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e))
                }
              }}
            >
              <Trash2 size={14} /> {t('form.delete')}
            </Button>
          )}
          <span className="ml-auto hidden text-[11px] text-faint sm:inline">{t(readOnly ? 'access.readOnlyShort' : 'form.saveHint')}</span>
          <Button type="button" variant="ghost" onClick={() => close()}>
            {t('form.cancel')}
          </Button>
          {!readOnly && (
            <Button type="submit" variant="primary" disabled={saving || uploading > 0}>
              {saving ? t('form.saving') : t('form.save')}
            </Button>
          )}
        </footer>
      </form>

      {viewer !== null && shotUrls.length > 0 && <Lightbox urls={shotUrls} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />}
    </div>
  )
}
