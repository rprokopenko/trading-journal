import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { ArchiveRestore, ArrowDown, ArrowUp, DatabaseBackup, Download, FileArchive, FolderOpen, Image as ImageIcon, MoreHorizontal, Plus, Search, Trash2, Upload } from 'lucide-react'
import { filesFromFolder, filesFromZip, parseNotionExport, type FileMap } from '../lib/notion'
import { useJournal, usePrefs, ALL } from '../state'
import type { NumberedTrade } from '../lib/types'
import { fmtDate, fmtPct, fmtR, tone } from '../lib/format'
import { summarize } from '../lib/stats'
import { fromCsv, toCsv } from '../lib/csv'
import { Button, Menu, MenuItem, Tag, Toast } from '../components/ui'
import TradeDrawer from '../components/TradeDrawer'
import { useConfirm } from '../components/Confirm'
import { ResultBadge } from '../components/ResultBadge'
import { EmptyState } from '../components/EmptyState'
import { Dropdown } from '../components/Dropdown'
import { fmtMoney } from '../lib/money'
import type { Key } from '../lib/i18n'

type SortKey = 'n' | 'opened_at' | 'closed_at' | 'duration' | 'potential_rr' | 'rr'

// Sort choices for the phone layout, where there are no column headers to click.
const SORTS: [SortKey, boolean][] = [
  ['n', true],
  ['n', false],
  ['rr', true],
  ['rr', false],
  ['duration', true],
  ['potential_rr', true],
]
const SORT_LABEL: Record<SortKey, Key> = {
  n: 'sort.n',
  opened_at: 'col.opened',
  closed_at: 'col.closed',
  duration: 'col.duration',
  potential_rr: 'col.potential',
  rr: 'col.rr',
}

/** Whole days between open and close (dates carry no time), or null if either is missing. */
function durationDays(x: { opened_at: string | null; closed_at: string | null }) {
  if (!x.opened_at || !x.closed_at) return null
  return Math.max(0, Math.round((Date.parse(x.closed_at) - Date.parse(x.opened_at)) / 86_400_000))
}

export default function JournalPage() {
  const { t, lang } = usePrefs()
  const { filtered, trades, loading, error, importMany, importItems, removeAll, strategies, strategyId, exportBackup, planRestore, restore, moneyOf, currency } = useJournal()
  const currencyOf = (id: string) => strategies.find((s) => s.id === id)?.settings.currency || '$'
  // Money column whenever any visible trade's strategy has an account size and risk.
  const showMoney = filtered.some((x) => moneyOf(x) !== null)
  const backupRef = useRef<HTMLInputElement>(null)
  const strategyName = (id: string) => strategies.find((s) => s.id === id)?.name ?? ''
  // In the "all strategies" view each trade says which strategy it belongs to.
  const showStrategy = strategyId === ALL && strategies.length > 1
  const importTarget = strategyName(strategyId === ALL ? (strategies[0]?.id ?? '') : strategyId)
  const [progress, setProgress] = useState<string | null>(null)
  const confirm = useConfirm()
  const zipRef = useRef<HTMLInputElement>(null)
  const dirRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<NumberedTrade | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'n', desc: true })
  const [toast, setToast] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (editing || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return
      if (e.key === 'n') {
        e.preventDefault()
        setEditing('new')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? filtered.filter((x) =>
          [x.symbol, x.notes, ...x.setups, ...x.move_types, String(x.n)].some((f) => f.toLowerCase().includes(q)),
        )
      : filtered
    const { key, desc } = sort
    return [...list].sort((a, b) => {
      const av = (key === 'duration' ? durationDays(a) : a[key]) ?? (desc ? -Infinity : Infinity)
      const bv = (key === 'duration' ? durationDays(b) : b[key]) ?? (desc ? -Infinity : Infinity)
      const c = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : (av as number) - (bv as number)
      return (desc ? -c : c) || b.n - a.n
    })
  }, [filtered, query, sort])

  const s = summarize(rows)

  const exportCsv = () => {
    const blob = new Blob(['\uFEFF' + toCsv(trades, strategyName)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ledger-trades-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importCsv = async (file: File) => {
    try {
      const inputs = fromCsv(await file.text())
      const n = await importMany(inputs)
      setToast(t('journal.importedInto', { n, s: importTarget }))
    } catch (e) {
      setToast(`${t('common.error')}: ${e instanceof Error ? e.message : e}`)
    }
  }

  const importNotion = async (load: () => Promise<FileMap>) => {
    setProgress(t('journal.reading'))
    try {
      const items = await parseNotionExport(await load())
      if (!items.length) {
        setToast(t('journal.nothing'))
        return
      }
      const n = await importItems(items, (done, total) => setProgress(t('journal.importing', { done, total })))
      setToast(t('journal.importedInto', { n, s: importTarget }))
    } catch (e) {
      setToast(`${t('common.error')}: ${e instanceof Error ? e.message : e}`)
    } finally {
      setProgress(null)
    }
  }

  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const backup = async () => {
    setProgress(t('backup.preparing'))
    try {
      const zip = await exportBackup((done, total) => setProgress(t('backup.progress', { done, total })))
      download(zip, `ledger-backup-${new Date().toISOString().slice(0, 10)}.zip`)
    } catch (e) {
      setToast(`${t('common.error')}: ${e instanceof Error ? e.message : e}`)
    } finally {
      setProgress(null)
    }
  }

  const restoreFrom = async (file: File) => {
    try {
      setProgress(t('journal.reading'))
      const plan = await planRestore(file)
      setProgress(null)
      if (!plan.trades.length) {
        setToast(t('backup.nothingNew', { skipped: plan.skipped }))
        return
      }
      const ok = await confirm({
        title: t('backup.restoreTitle'),
        body:
          t('backup.restoreBody', { n: plan.trades.length, skipped: plan.skipped }) +
          (plan.newStrategies.length ? ' ' + t('backup.restoreNew', { names: plan.newStrategies.join(', ') }) : ''),
        confirmLabel: t('backup.restore'),
      })
      if (!ok) return
      const n = await restore(plan, (done, total) => setProgress(t('journal.importing', { done, total })))
      setToast(t('backup.restored', { n }))
    } catch (e) {
      setToast(`${t('common.error')}: ${e instanceof Error ? e.message : e}`)
    } finally {
      setProgress(null)
    }
  }

  const deleteAll = async () => {
    const ok = await confirm({
      title: t('journal.deleteAllTitle'),
      body: t('journal.confirmDeleteAll', { n: trades.length }),
      confirmLabel: t('journal.deleteAll'),
      danger: true,
    })
    if (!ok) return
    setProgress('…')
    try {
      await removeAll()
    } catch (e) {
      setToast(`${t('common.error')}: ${e instanceof Error ? e.message : e}`)
    } finally {
      setProgress(null)
    }
  }

  const th = (key: SortKey | null, label: string, cls = '') => (
    <th className={clsx('h-9 px-3 font-normal whitespace-nowrap', cls)}>
      {key ? (
        <button
          className={clsx('inline-flex items-center gap-1 hover:text-fg', sort.key === key && 'text-fg')}
          onClick={() => setSort((p) => ({ key, desc: p.key === key ? !p.desc : true }))}
        >
          {label}
          {sort.key === key && (sort.desc ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
        </button>
      ) : (
        label
      )}
    </th>
  )

  return (
    <div className="stagger">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-80">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('journal.search')}
            className="h-8 w-full rounded-md border border-line bg-surface pr-2 pl-8 text-[13px] placeholder:text-faint hover:border-line-strong focus:border-line-strong focus:outline-none"
          />
        </div>
        <div className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
          <div className="md:hidden">
            <Dropdown<string>
              value={`${sort.key}:${sort.desc ? 'desc' : 'asc'}`}
              onChange={(v) => {
                const [key, dir] = v.split(':')
                setSort({ key: key as SortKey, desc: dir === 'desc' })
              }}
              options={SORTS.map(([key, desc]) => ({
                value: `${key}:${desc ? 'desc' : 'asc'}`,
                label: `${t(SORT_LABEL[key])} ${desc ? '↓' : '↑'}`,
              }))}
            />
          </div>
          <span className="flex-1 sm:hidden" />
          <Menu
            trigger={
              <Button variant="ghost" aria-label="More">
                <MoreHorizontal size={16} />
              </Button>
            }
          >
            {(close) => (
              <>
                <MenuItem onClick={() => (close(), zipRef.current?.click())}>
                  <FileArchive size={14} /> {t('journal.notionZip')}
                </MenuItem>
                <MenuItem onClick={() => (close(), dirRef.current?.click())}>
                  <FolderOpen size={14} /> {t('journal.notionFolder')}
                </MenuItem>
                <div className="my-1 h-px bg-line" />
                <MenuItem onClick={() => (close(), fileRef.current?.click())}>
                  <Upload size={14} /> {t('journal.import')}
                </MenuItem>
                <MenuItem onClick={() => (close(), exportCsv())}>
                  <Download size={14} /> {t('journal.export')}
                </MenuItem>
                <div className="my-1 h-px bg-line" />
                <MenuItem onClick={() => (close(), backup())}>
                  <DatabaseBackup size={14} /> {t('backup.download')}
                </MenuItem>
                <MenuItem onClick={() => (close(), backupRef.current?.click())}>
                  <ArchiveRestore size={14} /> {t('backup.restoreFrom')}
                </MenuItem>
                {trades.length > 0 && (
                  <>
                    <div className="my-1 h-px bg-line" />
                    <MenuItem danger onClick={() => (close(), deleteAll())}>
                      <Trash2 size={14} /> {t('journal.deleteAll')}
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </Menu>
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus size={15} /> {t('journal.new')}
            <kbd className="num ml-1 rounded max-sm:hidden border border-accent-fg/25 px-1 text-[10px] leading-4 opacity-60">N</kbd>
          </Button>
        </div>
        <input
          ref={zipRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importNotion(() => filesFromZip(f))
            e.target.value = ''
          }}
        />
        <input
          ref={dirRef}
          type="file"
          className="hidden"
          {...({ webkitdirectory: '' } as object)}
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])]
            if (fs.length) importNotion(async () => filesFromFolder(fs))
            e.target.value = ''
          }}
        />
        <input
          ref={backupRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) restoreFrom(f)
            e.target.value = ''
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importCsv(f)
            e.target.value = ''
          }}
        />
      </div>

      {error && <p className="mb-3 rounded-md border border-neg/30 bg-neg/5 px-3 py-2 text-[13px] text-neg">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {/* Phones: one card per trade instead of a 12-column table. */}
        <ul className="divide-y divide-line/70 md:hidden">
          {rows.map((x) => {
            const d = durationDays(x)
            const tags = [...x.move_types, ...x.setups]
            return (
              <li key={x.id}>
                <button type="button" onClick={() => setEditing(x)} className="block w-full px-4 py-3 text-left active:bg-raised/60">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="num w-6 text-faint">{x.n}</span>
                    <span className="font-medium">{x.symbol || '—'}</span>
                    {showStrategy && <span className="max-w-[110px] truncate text-[11px] text-faint">{strategyName(x.strategy_id)}</span>}
                    <span className="text-[12px] text-fg/70">
                      {x.direction ? <>{x.direction === 'long' ? '↗' : '↘'} {t(`dir.${x.direction}`)}</> : <span className="text-faint">—</span>}
                    </span>
                    <ResultBadge result={x.result} />
                    <span className={clsx('num ml-auto text-right text-[15px]', x.result === 'missed' ? 'text-warn' : tone(x.rr))}>
                      {x.result === 'missed' ? fmtR(x.potential_rr) : fmtR(x.rr)}
                      {moneyOf(x) !== null && <span className="block text-[11px] text-muted">{fmtMoney(moneyOf(x), currencyOf(x.strategy_id))}</span>}
                    </span>
                  </div>
                  <div className="num mt-1 flex items-center gap-1.5 pl-8 text-[12px] text-muted">
                    <span className="font-sans">
                      {fmtDate(x.opened_at, lang)}
                      {x.closed_at && x.closed_at !== x.opened_at && <> → {fmtDate(x.closed_at, lang)}</>}
                    </span>
                    {d !== null && <span className="text-faint">· {d === 0 ? t('dur.sameDay') : t('dur.days', { n: d })}</span>}
                    {x.potential_rr !== null && (
                      <span className="ml-auto text-faint">
                        {t('col.potential')} {x.potential_rr}
                      </span>
                    )}
                    {x.screenshots.length > 0 && (
                      <span className={clsx('inline-flex items-center gap-1 text-faint', x.potential_rr === null && 'ml-auto')}>
                        <ImageIcon size={12} />
                        {x.screenshots.length}
                      </span>
                    )}
                  </div>
                  {tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 pl-8">
                      {tags.map((m) => (
                        <Tag key={m} name={m} />
                      ))}
                    </div>
                  )}
                  {x.notes && <p className="mt-1.5 truncate pl-8 text-[12px] text-faint">{x.notes.split('\n')[0]}</p>}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="overflow-x-auto max-md:hidden">
          <table className="w-full min-w-[1180px] border-collapse text-left text-[13px]">
            <thead className="border-b border-line text-[12px] text-muted">
              <tr>
                {th('n', t('col.n'), 'w-12 text-right')}
                {showStrategy && th(null, t('strat.label'))}
                {th(null, t('col.symbol'))}
                {th('opened_at', t('col.opened'))}
                {th('closed_at', t('col.closed'))}
                {th('duration', t('col.duration'))}
                {th(null, t('col.direction'))}
                {th(null, t('col.result'))}
                {th('potential_rr', t('col.potential'), 'text-right')}
                {th('rr', t('col.rr'), 'text-right')}
                {showMoney && th(null, t('col.money'), 'text-right')}
                {th(null, t('col.move'))}
                {th(null, t('col.setups'))}
                {th(null, t('col.notes'))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr
                  key={x.id}
                  onClick={() => setEditing(x)}
                  className="cursor-pointer border-b border-line/70 last:border-0 hover:bg-raised/60"
                >
                  <td className="num px-3 py-2 text-right text-faint">{x.n}</td>
                  {showStrategy && <td className="max-w-[160px] truncate px-3 py-2 text-muted">{strategyName(x.strategy_id)}</td>}
                  <td className="px-3 py-2 font-medium">{x.symbol || '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{fmtDate(x.opened_at, lang)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{fmtDate(x.closed_at, lang)}</td>
                  <td className="num px-3 py-2 whitespace-nowrap text-muted">
                    {(() => {
                      const d = durationDays(x)
                      return d === null ? <span className="text-faint">—</span> : d === 0 ? t('dur.sameDay') : t('dur.days', { n: d })
                    })()}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-[12px] whitespace-nowrap text-fg/80">
                      {x.direction ? <>{x.direction === 'long' ? '↗' : '↘'} {t(`dir.${x.direction}`)}</> : <span className="text-faint">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <ResultBadge result={x.result} />
                  </td>
                  <td className="num px-3 py-2 text-right text-muted">{x.potential_rr ?? '—'}</td>
                  <td className={clsx('num px-3 py-2 text-right', x.result === 'missed' ? 'text-faint' : tone(x.rr))}>
                    {x.result === 'missed' ? '—' : fmtR(x.rr, { unit: false })}
                  </td>
                  {showMoney && (
                    <td className={clsx('num px-3 py-2 text-right whitespace-nowrap', tone(moneyOf(x) ?? 0))}>
                      {moneyOf(x) === null ? <span className="text-faint">—</span> : fmtMoney(moneyOf(x), currencyOf(x.strategy_id))}
                    </td>
                  )}
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      {x.move_types.map((m) => (
                        <Tag key={m} name={m} />
                      ))}
                    </div>
                  </td>
                  <td className="w-[340px] min-w-[300px] px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {x.setups.map((m) => (
                        <Tag key={m} name={m} />
                      ))}
                    </div>
                  </td>
                  <td className="max-w-[260px] truncate px-3 py-2 text-muted">{x.notes.split('\n')[0]}</td>
                  <td className="px-3 py-2 text-faint">
                    {x.screenshots.length > 0 && (
                      <span className="num inline-flex items-center gap-1 text-[11px]">
                        <ImageIcon size={13} />
                        {x.screenshots.length}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && rows.length === 0 && (
          <EmptyState action={<Button variant="outline" onClick={() => setEditing('new')}><Plus size={14} /> {t('journal.new')}</Button>} />
        )}
        {loading && <p className="px-4 py-10 text-center text-[13px] text-muted">{t('common.loading')}</p>}
        {rows.length > 0 && (
          <div className="num border-t border-line px-4 py-2.5 text-[12px] text-muted">
            {t('journal.footer', { n: rows.length, r: fmtR(s.netR), w: fmtPct(s.winRate) })}
            {currency && <> · {fmtMoney(rows.reduce((a, x) => a + (moneyOf(x) ?? 0), 0), currency)}</>}
          </div>
        )}
      </div>

      {editing && <TradeDrawer trade={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <Toast message={toast} onDone={() => setToast(null)} />
      {progress && (
        <div className="num anim-fade fixed bottom-20 left-1/2 z-50 sm:bottom-5 -translate-x-1/2 rounded-lg border border-line bg-raised px-3.5 py-2 text-[13px] shadow-lg">
          {progress}
        </div>
      )}
    </div>
  )
}
