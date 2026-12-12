import { cn } from '#/lib/utils'

import type { ComponentProps, CSSProperties } from 'react'

/** A row in a frosted card, like a wet pebble. Plain CSS: lists are too long
 * for real glass. */
export function PebbleRow({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      className={cn(
        'flex items-center rounded-[18px] bg-(--chip-bg) shadow-[inset_0_1px_0_var(--inset-glint),0_1px_3px_var(--well-shade)] transition-colors hover:bg-(--link-bg-hover)',
        className,
      )}
      {...props}
    />
  )
}

/** An icon in a glass bead of its colour, drawn in CSS. */
export function Bead({
  color,
  className,
  style,
  ...props
}: ComponentProps<'span'> & { color: string }) {
  return (
    <span
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--bead)_20%,transparent)] bg-[radial-gradient(circle_at_32%_18%,var(--inset-glint),transparent_52%)] text-[color-mix(in_oklab,var(--bead),var(--sea-ink)_28%)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--bead)_22%,transparent),inset_0_-4px_8px_color-mix(in_oklab,var(--bead)_22%,transparent)]',
        className,
      )}
      style={{ '--bead': color, ...style } as CSSProperties}
      {...props}
    />
  )
}
