import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { useAccess, useAuth, usePrefs } from '../state'
import { Logo } from '../components/Logo'
import { Button } from '../components/ui'
import { OFFER } from '../lib/offer'

/** Signed in, but without access: what it costs, how to get it, and the way back to the demo. */
export default function AccessPage() {
  const { t, lang, setLang } = usePrefs()
  const { user, enterDemo, signOut } = useAuth()
  const { status, error, refresh } = useAccess()
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const failed = status === 'error'

  const check = async () => {
    setBusy(true)
    await refresh()
    setBusy(false)
    setChecked(true)
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col px-5">
      <header className="flex h-16 items-center justify-between">
        <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <Logo /> Ledger
        </div>
        <button onClick={() => setLang(lang === 'en' ? 'ru' : 'en')} className="num h-8 rounded-md px-2 text-[12px] text-muted hover:bg-raised hover:text-fg" aria-label="Language">
          {lang.toUpperCase()}
        </button>
      </header>

      <main className="flex flex-1 flex-col justify-center py-10">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{t(failed ? 'access.failed' : 'access.title')}</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">{failed ? error : t('access.body')}</p>

        {!failed && (
          <>
            <dl className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface text-[14px]">
              {(['monthly', 'yearly'] as const).map((k) => (
                <div key={k} className="flex items-baseline justify-between px-4 py-3">
                  <dt className="text-muted">{t(`access.${k}`)}</dt>
                  <dd className="num text-[17px] font-medium">{OFFER[k]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              {t('access.how')} <span className="font-medium break-all text-fg">{user?.email}</span>
            </p>
            {OFFER.contactUrl && <p className="mt-1 text-[13px] break-all text-muted">{OFFER.contactUrl.replace(/^(https:\/\/|mailto:)/, '')}</p>}
          </>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          {!failed && OFFER.contactUrl && (
            <a href={OFFER.contactUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md bg-accent px-4 text-[14px] font-medium text-accent-fg hover:opacity-90">
              {t('access.contact')}
            </a>
          )}
          <Button variant="outline" className="h-10 px-4 text-[14px]" disabled={busy} onClick={check}>
            {t(failed ? 'access.retry' : 'access.check')}
          </Button>
          <Button variant="ghost" className="h-10 px-4 text-[14px]" onClick={enterDemo}>
            {t('landing.demo')}
          </Button>
        </div>
        {checked && !busy && !failed && (
          <p role="status" className="mt-3 text-[12px] text-warn">
            {t('access.notYet')}
          </p>
        )}
      </main>

      <footer className="border-t border-line py-4">
        <button onClick={() => signOut()} className="inline-flex items-center gap-2 text-[13px] text-muted hover:text-fg">
          <LogOut size={14} /> {t('nav.signOut')}
        </button>
      </footer>
    </div>
  )
}
