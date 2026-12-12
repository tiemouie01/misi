import { GlassTile } from '#/components/app/home-glass'

import type { ReactNode } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

/** Clear glass buttons on the ground: the water's own colour, lightly shaded. */
export const PILL_GLASS: GlassOptics = {
  dark: { tintColor: 'var(--water-deep)' },
  inner: 0.3,
  shadow: 0.5,
}

/** The top bar of the pages outside the app: a pill of clear glass that
 * scrolls away with the page. */
export function GlassBar({ children }: { children: ReactNode }) {
  return (
    <header className="page-wrap pt-[max(1rem,env(safe-area-inset-top))]">
      <GlassTile className="flex-row items-center justify-between gap-3 rounded-full p-2.5 sm:gap-4">
        {children}
      </GlassTile>
    </header>
  )
}
