import type { ReactNode } from 'react'
import { usePrefs } from '../state'

export function EmptyState({ action }: { action?: ReactNode }) {
  const { t } = usePrefs()
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <svg width="56" height="28" viewBox="0 0 56 28" className="mb-4 text-faint" aria-hidden>
        <path d="M2 24l12-10 9 7 13-14 18 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
      </svg>
      <h3 className="text-[14px] font-medium">{t('empty.title')}</h3>
      <p className="mt-1 max-w-xs text-[13px] text-muted">{t('empty.body')}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
