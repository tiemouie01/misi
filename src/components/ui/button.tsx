import { cva } from 'class-variance-authority'
import { Slot } from 'radix-ui'

import { COHESION } from '#/components/liquid-glass/engine'
import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { cn } from '#/lib/utils'

import type { VariantProps } from 'class-variance-authority'
import type { ComponentProps, ReactNode } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-bold no-underline transition-[background-color,border-color,color,box-shadow,transform,filter] outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lagoon focus-visible:outline-solid disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
  {
    variants: {
      variant: {
        default: 'btn-primary',
        /* A little lagoon in it: the kit's shading turns pure white lilac. */
        secondary:
          'border border-(--chip-line) bg-[color-mix(in_srgb,var(--chip-bg),var(--lagoon)_14%)] text-sea-ink hover:border-lagoon-deep hover:bg-(--link-bg-hover) hover:text-sea-ink',
        outline:
          'border border-(--chip-line) bg-transparent text-sea-ink hover:border-lagoon-deep hover:bg-(--chip-bg) hover:text-sea-ink',
        /* A selectable pill in a picker; pair with `aria-pressed`. */
        chip: 'border border-(--chip-line) bg-(--chip-bg) text-sea-ink hover:border-lagoon-deep hover:bg-(--link-bg-hover) hover:text-sea-ink aria-pressed:border-lagoon-deep aria-pressed:bg-lagoon-deep/12 aria-pressed:text-sea-ink',
        ghost:
          'text-sea-ink-soft shadow-none hover:bg-(--chip-bg) hover:text-sea-ink',
        destructive: 'bg-destructive text-white hover:bg-destructive/90',
        link: 'rounded-none p-0 text-lagoon-deep underline-offset-4 shadow-none hover:text-(--link-hover) hover:underline',
      },
      size: {
        default: 'h-10 px-5 py-2',
        sm: 'h-8 gap-1.5 px-3 text-xs',
        /* A touch-sized pill on phones, compact from `sm`. */
        chip: 'h-10 gap-1.5 px-3 text-xs sm:h-8',
        lg: 'h-12 px-7 text-base',
        icon: 'size-10 p-0',
        'icon-sm': 'size-8 p-0',
        'icon-lg': 'size-12 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

// Glass buttons that come close melt into one, even where one passes behind the
// other: a dialog's pinned action would lose its shape to what scrolls under it.
COHESION.on = false

/** The kit shades tinted glass heavily for big buttons; Misi's are flatter. */
const BOLD: GlassOptics = { inner: 0.3, fresnel: 0.5 }
const QUIET: GlassOptics = { light: 0.5, inner: 0, fresnel: 0, shadow: 0.5 }

const GLASS_VARIANTS = ['default', 'secondary', 'outline', 'destructive']

/** Solid variants, and a chip while it is selected, are liquid glass in their
 * own `bg-*` colour. The colour must be plain: a gradient stays flat CSS. */
function Button({
  className,
  variant,
  size,
  asChild = false,
  glass,
  children,
  ref,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** The glass it's made of, in place of its own (see `GlassButton`). */
    glass?: ReactNode
  }) {
  const Comp = asChild ? Slot.Root : 'button'
  const tinted =
    GLASS_VARIANTS.includes(variant ?? 'default') ||
    (variant === 'chip' && props['aria-pressed'] === true)

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-glass-host={glass || tinted ? '' : undefined}
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      {...props}
    >
      {/* The glass must be the button's first child. */}
      {glass}
      {!glass && tinted && (
        <GlassLayer
          material="tinted"
          optics={
            variant === 'secondary' ||
            variant === 'outline' ||
            variant === 'chip'
              ? QUIET
              : BOLD
          }
        />
      )}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  )
}

export { Button, buttonVariants }
