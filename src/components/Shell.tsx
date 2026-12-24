import { useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import { CalendarDays, FlaskConical, LayoutDashboard, List, LogOut, Moon, RotateCcw, Sun } from 'lucide-react'
import { useAccess, useAuth, useJournal, usePrefs } from '../state'
import { fmtDate } from '../lib/format'
import { OFFER } from '../lib/offer'
import { Logo } from './Logo'
import { Menu, MenuItem, Tag } from './ui'
import { Dropdown, MultiSelect } from './Dropdown'
import { PeriodPicker } from './PeriodPicker'
import { StrategySwitcher } from './StrategySwitcher'
import { useConfirm } from './Confirm'
import { distinctValues } from '../lib/stats'

export default function Shell() {
  const { t, theme, toggleTheme, lang, setLang } = usePrefs()
  const { mode, user, signOut } = useAuth()
  const { trades, filters, setFilters, resetDemoData, space, readOnly } = useJournal()
  const { until } = useAccess()
  const symbols = distinctValues(trades, (x) => [x.symbol])
  // Setups and move types share one list, most used first. Every tag starts ticked; unticking one hides
  // the trades that carry it. Hidden tags stay listed even when no trade in view has them.
  const usedTags = distinctValues(trades, (x) => [...x.setups, ...x.move_types])
  const hidden = filters.hiddenTags
  const tags = [...usedTags, ...hidden.filter((g) => !usedTags.includes(g))]
  const setHidden = (v: string[]) => setFilters({ ...filters, hiddenTags: v })
  const confirm = useConfirm()
  // The calendar pages by month itself, so a date range there would only hide trades.
  const { pathname } = useLocation()
  const showRange = !pathname.startsWith('/app/calendar')
  const latest = space === 'backtest' ? (trades[trades.length - 1]?.opened_at ?? null) : null

  // One highlight that glides to the active tab instead of jumping.
  const navRef = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const measure = () => {
      const el = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
      setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
    }
    measure()
    document.fonts?.ready.then(measure)
  }, [pathname, lang])

  const avatar = user?.user_metadata?.avatar_url as string | undefined
  const name = (user?.user_metadata?.full_name as string | undefined) ?? user?.email ?? t('nav.demo')

  const links = [
    { to: '/app', label: t('nav.overview'), end: true, icon: LayoutDashboard },
    { to: '/app/journal', label: t('nav.journal'), icon: List },
    { to: '/app/calendar', label: t('nav.calendar'), icon: CalendarDays },
    { to: '/app/backtest', label: t('nav.backtest'), icon: FlaskConical },
  ]
  const backtestLinks = [
    { to: '/app/backtest', label: t('nav.compare'), end: true },
    { to: '/app/backtest/overview', label: t('nav.overview') },
    { to: '/app/backtest/journal', label: t('nav.journal') },
  ]

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-3 px-4 sm:gap-6 sm:px-5">
          <div className="flex min-w-0 items-center gap-1">
            <NavLink to="/app" className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight">
              <Logo /> <span className="max-sm:hidden">Ledger</span>
            </NavLink>
            <span className="ml-1 text-[18px] font-light text-line-strong select-none">/</span>
            <StrategySwitcher />
          </div>
          <nav ref={navRef} className="relative hidden items-center gap-1 sm:flex">
            {pill && (
              <span
                aria-hidden
                className="absolute inset-y-0 rounded-md bg-raised transition-[left,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ left: pill.left, width: pill.width }}
              />
            )}
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  clsx('relative rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors', isActive ? 'text-fg' : 'text-muted hover:text-fg')
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            {mode === 'demo' && (
              <span className="mr-1 hidden rounded-full border border-line px-2 py-0.5 sm:inline text-[11px] font-medium tracking-wide text-muted uppercase">
                {t('nav.demo')}
              </span>
            )}
            <button
              onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}
              className="num h-8 rounded-md px-2 text-[12px] text-muted hover:bg-raised hover:text-fg"
              aria-label="Language"
            >
              {lang.toUpperCase()}
            </button>
            <button onClick={toggleTheme} className="grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Theme">
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <Menu
              trigger={
                <button className="ml-1 grid size-8 place-items-center overflow-hidden rounded-full border border-line bg-raised text-[12px] font-medium" aria-label="Account">
                  {avatar ? <img src={avatar} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : name.slice(0, 1).toUpperCase()}
                </button>
              }
            >
              {(close) => (
                <>
                  <div className="px-2 py-1.5">
                    <div className="truncate text-[13px] font-medium">{name}</div>
                    {user?.email && <div className="truncate text-[12px] text-muted">{user.email}</div>}
                    {until && !readOnly && <div className="mt-1 text-[12px] text-faint">{t('access.until', { d: fmtDate(until.slice(0, 10), lang, true) })}</div>}
                  </div>
                  <div className="my-1 h-px bg-line" />
                  {mode === 'demo' && (
                    <MenuItem
                      onClick={async () => {
                        close()
                        if (await confirm({ title: t('nav.resetDemo'), body: t('nav.resetDemoBody'), confirmLabel: t('nav.reset'), danger: true }))
                          resetDemoData()
                      }}
                    >
                      <RotateCcw size={14} /> {t('nav.resetDemo')}
                    </MenuItem>
                  )}
                  <MenuItem onClick={() => (close(), signOut())}>
                    <LogOut size={14} /> {mode === 'demo' ? t('nav.exitDemo') : t('nav.signOut')}
                  </MenuItem>
                </>
              )}
            </Menu>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1320px] px-3 sm:px-5">
        {readOnly && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-warn/30 bg-warn/[0.06] px-4 py-2.5 text-[13px]">
            <span>
              {until && <>{t('access.ended', { d: fmtDate(until.slice(0, 10), lang, true) })} </>}
              <span className="text-muted">{t('access.readOnly')}</span>
            </span>
            {OFFER.contactUrl && (
              <a href={OFFER.contactUrl} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-4">
                {t('access.renew')}
              </a>
            )}
          </div>
        )}
        {space === 'backtest' && (
          <nav aria-label={t('nav.backtest')} className="flex gap-5 border-b border-line px-1 pt-1">
            {backtestLinks.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  clsx('-mb-px border-b-2 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors', isActive ? 'border-fg text-fg' : 'border-transparent text-muted hover:text-fg')
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2 py-3 sm:py-4">
          {showRange && (
            <PeriodPicker
              range={filters.range}
              from={filters.from}
              to={filters.to}
              latest={latest}
              onChange={(range, from, to) => setFilters({ ...filters, range, from, to })}
            />
          )}
          <Dropdown
            value={filters.symbol}
            onChange={(v) => setFilters({ ...filters, symbol: v })}
            options={[{ value: '', label: t('filter.symbol') }, ...symbols.map((s) => ({ value: s, label: s }))]}
          />
          <Dropdown<'' | 'long' | 'short'>
            value={filters.direction}
            onChange={(v) => setFilters({ ...filters, direction: v })}
            options={[
              { value: '', label: t('filter.direction') },
              { value: 'long', label: `↗ ${t('dir.long')}` },
              { value: 'short', label: `↘ ${t('dir.short')}` },
            ]}
          />
          {tags.length > 0 && (
            <MultiSelect
              options={tags}
              value={tags.filter((g) => !hidden.includes(g))}
              onChange={(shown) => setHidden(tags.filter((g) => !shown.includes(g)))}
              label={hidden.length ? t('filter.tagsHidden', { n: hidden.length }) : t('filter.tags')}
              searchPlaceholder={t('filter.tagsSearch')}
              clearLabel={t('filter.tagsAll')}
              showClear={hidden.length > 0}
              onClear={() => setHidden([])}
              renderOption={(o) => <Tag name={o} />}
            />
          )}
          {hidden.map((g) => (
            <span key={g} title={t('filter.tagHidden')} className="contents">
              <Tag name={g} className="line-through decoration-faint opacity-70" onRemove={() => setHidden(hidden.filter((x) => x !== g))} />
            </span>
          ))}
        </div>
        <main className="pb-24 sm:pb-16">
          <Outlet />
        </main>
      </div>

      {/* Phones: navigation as a bottom tab bar, within thumb reach. */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              clsx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors [&>svg]:transition-transform [&>svg]:duration-300', isActive ? 'text-fg [&>svg]:-translate-y-px [&>svg]:scale-110' : 'text-faint')
            }
          >
            <l.icon size={18} strokeWidth={1.8} />
            {l.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
