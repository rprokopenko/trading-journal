import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { useJournal, usePrefs } from '../state'
import { Button, Segmented } from './ui'
import { DatePicker } from './DatePicker'
import { DEFAULT_CHALLENGE, fmtMoney, moneyPerR, type ChallengeRules, type StrategySettings } from '../lib/money'
import type { Strategy } from '../lib/types'

const inputCls =
  'num h-9 w-full rounded-md border border-line bg-bg px-2.5 text-[13px] placeholder:text-faint hover:border-line-strong focus:border-line-strong focus:outline-none'
const CURRENCIES = ['$', '€', '£'] as const

/** Number field that keeps what the user typed until it parses. */
function NumberInput({ value, onChange, placeholder, suffix }: { value: number | null | undefined; onChange(v: number | null): void; placeholder?: string; suffix?: string }) {
  const [text, setText] = useState(value?.toString() ?? '')
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value)
          const v = e.target.value.replace(/[\s\u2009]/g, '').replace(',', '.')
          const n = v === '' ? null : Number(v)
          onChange(n !== null && Number.isFinite(n) && n >= 0 ? n : null)
        }}
        className={clsx(inputCls, suffix && 'pr-7')}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12px] text-faint">{suffix}</span>}
    </div>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-faint">{hint}</span>}
    </label>
  )
}

/** Account size, risk per trade and prop challenge rules of one strategy. */
export function StrategySettingsDialog({ strategy, onClose }: { strategy: Strategy; onClose(): void }) {
  const { t } = usePrefs()
  const { saveStrategySettings } = useJournal()
  const [s, setS] = useState<StrategySettings>(strategy.settings ?? {})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const challenge: ChallengeRules = s.challenge ?? { ...DEFAULT_CHALLENGE, enabled: false }
  const setChallenge = (patch: Partial<ChallengeRules>) => setS((x) => ({ ...x, challenge: { ...challenge, ...patch } }))
  const perR = moneyPerR(s)
  const cur = s.currency || '$'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const clean: StrategySettings = { account: s.account ?? null, riskPct: s.riskPct ?? null, currency: cur }
      if (challenge.enabled) clean.challenge = challenge
      await saveStrategySettings(strategy.id, clean)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  // Portalled to <body>: it is opened from the header, whose backdrop blur would otherwise clip a fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal aria-labelledby="strategy-settings-title">
      <div className="anim-fade absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <form
        onSubmit={(e) => (e.preventDefault(), save())}
        className="anim-pop relative flex max-h-[calc(100dvh-32px)] w-full max-w-[460px] flex-col rounded-xl border border-line bg-surface shadow-2xl shadow-black/40"
      >
        <header className="border-b border-line px-5 py-4">
          <h2 id="strategy-settings-title" className="text-[15px] font-medium">
            {t('settings.title', { name: strategy.name })}
          </h2>
        </header>

        <div className="space-y-6 overflow-y-auto px-5 py-5">
          <section className="space-y-3">
            <div>
              <h3 className="text-[13px] font-medium">{t('settings.money')}</h3>
              <p className="mt-0.5 text-[12px] text-muted">{t('settings.moneySub')}</p>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Row label={t('settings.account')}>
                <NumberInput value={s.account} onChange={(account) => setS((x) => ({ ...x, account }))} placeholder="100000" />
              </Row>
              <div>
                <span className="mb-1.5 block text-[12px] text-muted">{t('settings.currency')}</span>
                <Segmented value={cur as (typeof CURRENCIES)[number]} onChange={(currency) => setS((x) => ({ ...x, currency }))} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
              </div>
            </div>
            <Row label={t('settings.risk')} hint={perR ? t('settings.perR', { v: fmtMoney(perR, cur, { sign: false }) }) : t('settings.riskHint')}>
              <NumberInput value={s.riskPct} onChange={(riskPct) => setS((x) => ({ ...x, riskPct }))} placeholder="1" suffix="%" />
            </Row>
          </section>

          <section className="space-y-3">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <span>
                <span className="block text-[13px] font-medium">{t('settings.challenge')}</span>
                <span className="mt-0.5 block text-[12px] text-muted">{t('settings.challengeSub')}</span>
              </span>
              <input
                type="checkbox"
                checked={challenge.enabled}
                onChange={(e) => setChallenge({ enabled: e.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-pos peer-focus-visible:outline-2 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"
              />
            </label>
            {challenge.enabled && (
              <div className="anim-fade space-y-3">
                {!perR && <p className="rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[12px] text-warn">{t('settings.needMoney')}</p>}
                <div className="grid grid-cols-3 gap-3">
                  <Row label={t('settings.target')}>
                    <NumberInput value={challenge.targetPct} onChange={(v) => setChallenge({ targetPct: v ?? 0 })} suffix="%" />
                  </Row>
                  <Row label={t('settings.daily')}>
                    <NumberInput value={challenge.dailyLossPct} onChange={(v) => setChallenge({ dailyLossPct: v ?? 0 })} suffix="%" />
                  </Row>
                  <Row label={t('settings.maxLoss')}>
                    <NumberInput value={challenge.maxLossPct} onChange={(v) => setChallenge({ maxLossPct: v ?? 0 })} suffix="%" />
                  </Row>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="mb-1.5 block text-[12px] text-muted">{t('settings.start')}</span>
                    <DatePicker value={challenge.start} onChange={(start) => setChallenge({ start })} className="w-full" />
                  </div>
                  <Row label={t('settings.minDays')}>
                    <NumberInput value={challenge.minDays} onChange={(minDays) => setChallenge({ minDays: minDays ? Math.round(minDays) : null })} placeholder="—" />
                  </Row>
                </div>
                <p className="text-[11px] leading-relaxed text-faint">{t('settings.challengeNote')}</p>
              </div>
            )}
          </section>
          {error && <p className="text-[12px] text-neg">{error}</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('form.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {t('form.save')}
          </Button>
        </footer>
      </form>
    </div>,
    document.body,
  )
}
