/** Makes a bar a glass tube: a shaded inside, and light along the top of
 * whatever fills it. */
export const TUBE =
  'relative rounded-full bg-lagoon-deep/16 after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:bg-linear-to-b after:from-white/30 after:to-transparent after:to-60% after:shadow-[inset_0_1px_2px_var(--well-shade)] dark:after:from-white/15'

/** A shallow tray pressed into a card. */
export const TRAY =
  'rounded-3xl bg-lagoon-deep/6 shadow-[inset_0_1px_3px_var(--well-shade),0_1px_0_var(--inset-glint)]'

/** Over-budget figures: coral deep enough to read on a tray. */
export const OVER_TEXT =
  'text-[color-mix(in_oklab,var(--coral-deep),var(--sea-ink)_30%)]'
