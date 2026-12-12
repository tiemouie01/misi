import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { Button } from '#/components/ui/button'

import type { ComponentProps } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

/** A `Button` of clear glass, which bends the page behind it. Only for straight
 * on the ground: on cards and dialogs it has nothing to bend, and `Button`
 * itself is already tinted glass. */
export function GlassButton({
  tint,
  optics,
  ...props
}: ComponentProps<typeof Button> & {
  /** How much tint covers what's behind it, 0 to 1. */
  tint?: number
  optics?: GlassOptics
}) {
  return (
    <Button
      variant="ghost"
      glass={<GlassLayer tint={tint} optics={optics} />}
      {...props}
    />
  )
}
