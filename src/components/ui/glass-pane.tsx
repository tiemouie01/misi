import { GlassLayer } from '#/components/liquid-glass/glass-layer'

import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

/** Thick, calm glass: the rim bends what is behind it, the face stays plain
 * enough to read on. Its colour is the host's `--glass-tint` (set by the
 * `glass-pane` class). */
const PANE: GlassOptics = {
  bendMode: 'radial',
  bendDepth: 0.7,
  bendCurve: 12,
  saturation: 1.4,
  dispersion: 0,
  light: 0,
  cursorLight: false,
  mirror: 0,
  shadow: 0,
  borderColor: '#ffffff',
  borderAlpha: 0.7,
  dark: { tint: 0.72, borderColor: 'var(--water-foam)', borderAlpha: 0.28 },
}

/** Makes the element it sits in a pane of liquid glass. Must be the first child
 * of an element with `data-glass-host` and the `glass-pane` class, which must
 * not scroll itself (the glass is drawn a little past its edge). */
export function GlassPane() {
  return (
    <>
      <GlassLayer swell={false} tint={0.84} blur={6} optics={PANE} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-2 rounded-[inherit] shadow-(--card-lift)"
      />
    </>
  )
}
