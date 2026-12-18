import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { CheckCircle2, Settings2, XCircle } from 'lucide-react'
import { useJournal, usePrefs } from '../state'
import { challengeState, fmtMoney } from '../lib/money'
import { isoDate } from '../lib/period'
import { fmtDate, tone } from '../lib/format'
import { StrategySettingsDialog } from './StrategySettings'

function Stat({ label, value, sub, valueClass }: { label: string; value: string; sub?: string; valueClass?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-muted">{label}</div>
      <div className={clsx('num mt-1 text-[17px] leading-none tracking-tight', valueClass)}>{value}</div>
      {sub && <div className="num mt-1.5 truncate text-[11px] text-faint">{sub}</div>}
    </div>
  )
}

/** Where the open strategy's prop challenge stands: target progress and room left to each loss limit. */
export function ChallengePanel() {
  const { t, lang } = usePrefs()
  const { strategy, trades } = useJournal()
  const [editing, setEditing] = useState(false)
  const settings = strategy?.settings
  const st = useMemo(() => (settings ? challengeState(trades, settings, isoDate(new Date())) : null), [trades, settings])
  if (!strategy || !settings?.challenge?.enabled) return null

  const cur = settings.currency || '$'
  const m = (v: number, sign = true) => fmtMoney(v, cur, { sign })
  const rules = settings.challenge

  return (
    <section className="min-w-0 rounded-xl border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="text-[13px] font-medium">{t('challenge.title')}</h2>
          {rules.start && <span className="text-[12px] text-muted">{t('challenge.since', { d: fmtDate(rules.start, lang, true) })}</span>}
          {st && (
            <span
              className={clsx(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                st.status === 'passed' && 'border-pos/30 bg-pos/10 text-pos',
                st.status === 'failed' && 'border-neg/30 bg-neg/10 text-neg',
                st.status === 'running' && 'border-line text-muted',
              )}
            >
              {st.status === 'passed' && <CheckCircle2 size={12} />}
              {st.status === 'failed' && <XCircle size={12} />}
              {st.status === 'running'
                ? t('challenge.running')
                : st.status === 'passed'
                  ? t('challenge.passed')
                  : t(st.failReason === 'daily' ? 'challenge.failedDaily' : 'challenge.failedMax', { d: fmtDate(st.failedOn, lang) })}
            </span>
          )}
        </div>
        <button type="button" onClick={() => setEditing(true)} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-raised hover:text-fg">
          <Settings2 size={13} /> {t('challenge.rules')}
        </button>
      </header>

      {!st ? (
        <p className="px-4 pt-3 pb-4 text-[13px] text-muted sm:px-5">{t('settings.needMoney')}</p>
      ) : (
        <div className="px-4 pt-3 pb-4 sm:px-5">
          {/* Progress to the profit target. */}
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[12px] text-muted">{t('challenge.profit')}</span>
            <span className="num text-[12px] text-muted">
              <span className={clsx('text-[15px]', tone(st.profit))}>{m(st.profit)}</span> / {m(st.target, false)} · {Math.round(st.progress * 100)}%
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised">
            <div
              className={clsx('anim-grow-x h-full origin-left rounded-full', st.status === 'failed' ? 'bg-neg/60' : 'bg-pos')}
              style={{ width: `${Math.max(st.progress * 100, st.progress > 0 ? 1.5 : 0)}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            <Stat label={t('challenge.balance')} value={m(st.balance, false)} sub={m(settings.account ?? 0, false) + ' →'} />
            <Stat
              label={t('challenge.toFloor')}
              value={m(Math.max(0, st.roomToFloor), false)}
              valueClass={st.roomToFloor < st.dailyLimit ? 'text-warn' : undefined}
              sub={t('challenge.floorAt', { v: m(st.floor, false) })}
            />
            <Stat
              label={t('challenge.today')}
              value={m(st.today.pnl)}
              valueClass={st.today.room < st.dailyLimit * 0.4 ? 'text-warn' : tone(st.today.pnl)}
              sub={t('challenge.dailyLeft', { v: m(Math.max(0, st.today.room), false) })}
            />
            <Stat
              label={t('challenge.days')}
              value={st.minDays ? t('challenge.daysOf', { n: st.tradingDays, m: st.minDays }) : String(st.tradingDays)}
              sub={st.worstDay ? `${t('challenge.worst')}: ${m(st.worstDay.pnl)}` : undefined}
            />
          </div>
        </div>
      )}
      {editing && <StrategySettingsDialog strategy={strategy} onClose={() => setEditing(false)} />}
    </section>
  )
}
