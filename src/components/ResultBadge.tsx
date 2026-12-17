import clsx from 'clsx'
import type { Result } from '../lib/types'
import { usePrefs } from '../state'

const STYLE: Record<Result, string> = {
  take: 'text-pos bg-pos/10 border-pos/20',
  loss: 'text-neg bg-neg/10 border-neg/20',
  breakeven: 'text-muted bg-raised border-line',
  missed: 'text-faint border-dashed border-line-strong',
}

export function ResultBadge({ result }: { result: Result }) {
  const { t } = usePrefs()
  return (
    <span className={clsx('inline-flex h-5 items-center rounded-[5px] border px-1.5 text-[12px] font-medium', STYLE[result])}>
      {t(`res.${result}`)}
    </span>
  )
}
