import { GlassCard } from '#/components/liquid-glass/glass-card'
import { cn } from '#/lib/utils'

import type { ComponentProps, CSSProperties } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

/** Deep-water glass: clear enough to see the waves bend, dark enough for
 * white text. */
const WATER_TINT = { tintColor: '#0b3a3d' }
const TILE_GLASS: GlassOptics = { dark: WATER_TINT, saturation: 1.1 }
/** The tile's look until the glass first draws, and without WebGL2. */
const tileFallback: CSSProperties = {
  background: 'var(--chip-bg)',
  borderColor: 'var(--chip-line)',
  color: 'var(--sea-ink)',
}

/** A tile of liquid glass for the headline figures straight on the ground. */
export function GlassTile({ className, ...props }: ComponentProps<'div'>) {
  return (
    <GlassCard
      tint={0.5}
      blur={2}
      optics={TILE_GLASS}
      style={tileFallback}
      className={cn('flex flex-col', className)}
      {...props}
    />
  )
}
