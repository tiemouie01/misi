import { useEffect, useRef } from 'react'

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
  dark: { tint: 0.72, borderColor: '#8de5db', borderAlpha: 0.28 },
}

/** Floats over the page, so more of it is covered. */
const FLOATING: GlassOptics = { ...PANE, dark: { ...PANE.dark, tint: 0.84 } }

/** Makes the element it sits in a pane of liquid glass. Must be the first child
 * of an element with `data-glass-host` and the `glass-pane` class, which must
 * not scroll itself (the glass is drawn a little past its edge). */
export function GlassPane({ floating = false }: { floating?: boolean }) {
  const shadowRef = useRef<HTMLSpanElement>(null)

  // Glass that slides or zooms in pictures the page where it started from.
  useEffect(() => {
    const host = shadowRef.current?.parentElement
    if (!host) return
    const remeasure = (event: AnimationEvent) => {
      if (event.target === host) host.dispatchEvent(new Event('glass-measure'))
    }
    host.addEventListener('animationend', remeasure)
    return () => host.removeEventListener('animationend', remeasure)
  }, [])

  return (
    <>
      <GlassLayer
        swell={false}
        tint={floating ? 0.92 : 0.88}
        blur={floating ? 10 : 4}
        optics={floating ? FLOATING : PANE}
      />
      <span
        ref={shadowRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-2 rounded-[inherit] shadow-(--card-lift)"
      />
    </>
  )
}
