import { GlassCard } from '#/components/liquid-glass/glass-card'
import { cn } from '#/lib/utils'

import type { ComponentProps, CSSProperties } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

/** Deep-water glass: clear enough to see the waves bend, dark enough for
 * white text. */
const TILE_GLASS: GlassOptics = {
  tintColor: '#07383c',
  saturation: 1.2,
  borderColor: '#d7fff9',
  borderAlpha: 0.32,
  light: 0.22,
}
/** The tile's look until the glass first draws, and without WebGL2. */
const tileFallback: CSSProperties = {
  background: 'rgba(7, 56, 60, 0.56)',
  borderColor: 'var(--chip-line)',
  color: 'var(--sea-ink)',
}

/** A tile of liquid glass for the headline figures straight on the ground. */
export function GlassTile({ className, ...props }: ComponentProps<'div'>) {
  return (
    <GlassCard
      tint={0.56}
      blur={2}
      optics={TILE_GLASS}
      style={tileFallback}
      className={cn('flex min-w-0 flex-col', className)}
      {...props}
    />
  )
}
