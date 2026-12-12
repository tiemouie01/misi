import { cva } from 'class-variance-authority'
import { Toggle as TogglePrimitive } from 'radix-ui'

import { cn } from '#/lib/utils'

import type { VariantProps } from 'class-variance-authority'
import type { ComponentProps, ReactNode } from 'react'

const toggleVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-semibold whitespace-nowrap text-sea-ink-soft outline-none transition-colors hover:text-sea-ink focus-visible:outline-2 focus-visible:outline-lagoon focus-visible:outline-solid disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4',
  {
    variants: {
      variant: {
        default:
          'data-[state=on]:bg-lagoon-deep/15 data-[state=on]:text-lagoon-deep',
        outline:
          'border border-(--chip-line) bg-transparent hover:border-lagoon-deep hover:bg-(--chip-bg)',
      },
      size: {
        default: 'h-9 min-w-9 px-3',
        sm: 'h-8 min-w-8 px-2.5',
        lg: 'h-10 min-w-10 px-4',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

/** For an option a glass lens travels to: the lens carries its highlight. */
const lensItemClassName =
  'relative transition-none hover:text-sea-ink focus-visible:outline-2 focus-visible:outline-lagoon focus-visible:outline-solid data-[state=active]:text-(--lens-ink) data-[state=on]:bg-transparent data-[state=on]:text-(--lens-ink) data-[state=active]:[[data-glass-traveling]_&]:text-sea-ink data-[state=on]:[[data-glass-traveling]_&]:text-sea-ink'

/** An option's content, over the highlight the glass lens leaves and lands on.
 * Only the selected option may have the highlight. */
function LensHighlight({
  selected,
  children,
}: {
  selected: boolean
  children: ReactNode
}) {
  return (
    <>
      {selected && (
        <span
          aria-hidden
          data-glass-highlight=""
          className="absolute inset-0 rounded-full bg-(--lens) [[data-glass-moving]_&]:opacity-0"
        />
      )}
      <span className="relative z-20 inline-flex items-center gap-1.5">
        {children}
      </span>
    </>
  )
}

function Toggle({
  className,
  variant,
  size,
  ...props
}: ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { LensHighlight, lensItemClassName, Toggle, toggleVariants }
