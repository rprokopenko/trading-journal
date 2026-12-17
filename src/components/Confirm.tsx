import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './ui'
import { usePrefs } from '../state'

interface ConfirmOptions {
  title: string
  body?: ReactNode
  confirmLabel?: string
  danger?: boolean
}
type Ask = (o: ConfirmOptions) => Promise<boolean>

const Ctx = createContext<Ask>(() => Promise.resolve(false))
/** Promise-based replacement for window.confirm. */
export const useConfirm = () => useContext(Ctx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve(v: boolean): void }) | null>(null)
  const ask = useCallback<Ask>((o) => new Promise((resolve) => setState({ ...o, resolve })), [])
  return (
    <Ctx.Provider value={ask}>
      {children}
      {state && (
        <ConfirmDialog
          {...state}
          onDone={(v) => {
            state.resolve(v)
            setState(null)
          }}
        />
      )}
    </Ctx.Provider>
  )
}

function ConfirmDialog({ title, body, confirmLabel, danger, onDone }: ConfirmOptions & { onDone(v: boolean): void }) {
  const { t } = usePrefs()
  const okRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    okRef.current?.focus()
    // Capture phase so the drawer underneath never sees these keys.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onDone(false)
      } else if (e.key === 'Enter') {
        e.stopPropagation()
        e.preventDefault()
        onDone(true)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [onDone])

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="alertdialog" aria-modal aria-labelledby="confirm-title">
      <div className="anim-fade absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={() => onDone(false)} />
      <div className="anim-pop relative w-full max-w-[400px] rounded-xl border border-line bg-surface p-5 shadow-2xl shadow-black/40">
        <div className="flex gap-3.5">
          {danger && (
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-neg/12 text-neg">
              <AlertTriangle size={17} />
            </div>
          )}
          <div className="min-w-0 pt-0.5">
            <h2 id="confirm-title" className="text-[15px] font-medium">
              {title}
            </h2>
            {body && <div className="mt-1.5 text-[13px] leading-relaxed text-muted">{body}</div>}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onDone(false)}>
            {t('form.cancel')}
          </Button>
          <Button
            ref={okRef}
            variant={danger ? 'dangerSolid' : 'primary'}
            onClick={() => onDone(true)}
          >
            {confirmLabel ?? 'OK'}
          </Button>
        </div>
      </div>
    </div>
  )
}
