import { useEffect, useRef, useState } from 'react'

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3

/**
 * Animates a number toward `target`: from 0 on first render, then from the
 * value on screen whenever the target changes (e.g. switching the period).
 */
export function useCountUp(target: number, ms = 700) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0))
  const shown = useRef(value)

  useEffect(() => {
    if (prefersReducedMotion() || !Number.isFinite(target)) {
      shown.current = target
      setValue(target)
      return
    }
    const from = shown.current
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms)
      const v = p === 1 ? target : from + (target - from) * easeOutCubic(p)
      shown.current = v
      setValue(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])

  return value
}
