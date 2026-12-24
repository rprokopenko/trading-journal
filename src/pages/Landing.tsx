import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { useAuth, usePrefs } from '../state'
import { cloudEnabled } from '../lib/supabase'
import { OFFER } from '../lib/offer'
import { Logo } from '../components/Logo'
import { Button } from '../components/ui'
import { buildDemo } from '../lib/demo'
import { equityCurve, numberTrades, summarize } from '../lib/stats'
import { useCountUp } from '../lib/motion'
import { fmtPct, fmtR } from '../lib/format'

function GoogleMark() {
  return (
    <svg width="15" height="15" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

/** A real preview: the demo journal's own equity curve, not an illustration. */
function Preview() {
  const { t } = usePrefs()
  const { pts, s } = useMemo(() => {
    const demo = buildDemo()
    const trades = numberTrades(demo.trades.filter((x) => x.strategy_id === demo.strategies[0].id))
    return { pts: equityCurve(trades), s: summarize(trades) }
  }, [])
  const W = 520
  const H = 180
  const min = Math.min(...pts.map((p) => p.equity), 0)
  const max = Math.max(...pts.map((p) => p.equity))
  const x = (i: number) => (i / (pts.length - 1)) * W
  const y = (v: number) => H - 8 - ((v - min) / (max - min || 1)) * (H - 16)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.equity).toFixed(1)}`).join('')

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
        <PreviewStat label={t('kpi.netR')} n={s.netR} fmt={fmtR} />
        <PreviewStat label={t('kpi.winRate')} n={s.winRate} fmt={fmtPct} />
        <PreviewStat label={t('kpi.avgWin')} n={s.avgWin} fmt={fmtR} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={t('chart.equity')}>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeDasharray="3 4" />
        <path className="anim-fill" d={`${line}L${W},${H}L0,${H}Z`} fill="var(--chart-fill)" />
        <path className="anim-draw" pathLength={1} d={line} fill="none" stroke="var(--chart-line)" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

function PreviewStat({ label, n, fmt }: { label: string; n: number | null; fmt(n: number | null): string }) {
  const shown = useCountUp(n ?? 0, 1200)
  return (
    <div className="min-w-0 px-3 py-3 sm:px-4">
      <div className="truncate text-[11px] text-muted">{label}</div>
      <div className="num mt-0.5 text-[18px]">{n === null ? fmt(null) : fmt(shown)}</div>
    </div>
  )
}

export default function Landing() {
  const { t, theme, toggleTheme, lang, setLang } = usePrefs()
  const { signInWithGoogle, enterDemo } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  const demo = () => {
    enterDemo()
    navigate('/app')
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-[1120px] flex-col px-6">
      <header className="flex h-16 items-center justify-between">
        <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <Logo /> Ledger
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setLang(lang === 'en' ? 'ru' : 'en')} className="num h-8 rounded-md px-2 text-[12px] text-muted hover:bg-raised hover:text-fg">
            {lang.toUpperCase()}
          </button>
          <button onClick={toggleTheme} className="grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-fg" aria-label="Theme">
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <main className="grid flex-1 items-center gap-14 py-16 lg:grid-cols-[1fr_520px]">
        <div className="stagger">
          <h1 className="text-[44px] leading-[1.05] font-semibold tracking-[-0.035em] whitespace-pre-line sm:text-[56px]">{t('landing.title')}</h1>
          <p className="mt-5 max-w-[520px] text-[15px] leading-relaxed text-muted">{t('landing.sub')}</p>
          <div className="mt-8 flex flex-wrap gap-2.5">
            {cloudEnabled && (
              <Button
                variant="primary"
                className="h-10 px-4 text-[14px]"
                onClick={() => signInWithGoogle().catch((e) => setError(String(e.message ?? e)))}
              >
                <GoogleMark /> {t('landing.google')}
              </Button>
            )}
            <Button variant="outline" className="h-10 px-4 text-[14px]" onClick={demo}>
              {t('landing.demo')}
            </Button>
          </div>
          <p className="mt-3 text-[12px] text-faint">{cloudEnabled ? t('landing.demoNote') : t('landing.noCloud')}</p>
          {cloudEnabled && <p className="mt-1 text-[12px] text-muted">{t('landing.price', { m: OFFER.monthly, y: OFFER.yearly })}</p>}
          {error && <p className="mt-2 text-[12px] text-neg">{error}</p>}
        </div>
        <div className="anim-rise [animation-delay:150ms]">
          <Preview />
        </div>
      </main>

      <section className="stagger grid gap-8 border-t border-line py-10 sm:grid-cols-3 [&>*]:[animation-delay:350ms]">
        {(['1', '2', '3'] as const).map((n) => (
          <div key={n}>
            <h3 className="text-[13px] font-medium">{t(`landing.f${n}`)}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{t(`landing.f${n}d`)}</p>
          </div>
        ))}
      </section>
      <footer className="flex items-center justify-between border-t border-line py-5 text-[12px] text-faint">
        <span>Ledger</span>
        <a href={import.meta.env.VITE_REPO_URL || "https://github.com/rprokopenko/trading-journal"} className="hover:text-fg" target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </footer>
    </div>
  )
}
