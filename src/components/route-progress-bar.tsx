import { useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

/** Delay before showing so fast/cached transitions never flash a bar. */
const SHOW_DELAY_MS = 150
/** Time for the bar to finish to 100% and fade away once navigation lands. */
const FINISH_MS = 220

/**
 * Subtle top-edge water-current progress line for navigations whose route
 * chunk or loader takes longer than a frame or two.
 */
export function RouteProgressBar() {
  const isNavigating = useRouterState({
    select: (state) =>
      state.status === 'pending' &&
      state.resolvedLocation !== undefined &&
      state.location.pathname !== state.resolvedLocation.pathname,
  })
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (isNavigating) {
      const timer = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS)
      return () => window.clearTimeout(timer)
    }
    if (!visible) return undefined
    const timer = window.setTimeout(() => setVisible(false), FINISH_MS)
    return () => window.clearTimeout(timer)
  }, [isNavigating, visible])

  if (!visible) return null

  const phase = isNavigating ? 'loading' : 'finishing'

  return (
    <div
      aria-hidden
      data-glass-skip=""
      data-route-progress={phase}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
    >
      <div
        className={
          phase === 'loading'
            ? 'route-progress-fill route-progress-loading h-full w-full origin-left bg-linear-to-r from-(--water-current) via-(--water-light) to-(--water-foam) shadow-[0_0_10px_var(--water-light)]'
            : 'route-progress-fill route-progress-finishing h-full w-full origin-left bg-linear-to-r from-(--water-current) via-(--water-light) to-(--water-foam)'
        }
      />
    </div>
  )
}
