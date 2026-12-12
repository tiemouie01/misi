import { cn } from '#/lib/utils'

import type { ComponentProps } from 'react'

function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-10 w-full min-w-0 glass-well rounded-xl border px-3 py-2 text-base text-sea-ink sm:text-sm outline-none transition-[border-color,box-shadow,background-color] placeholder:text-sea-ink-soft/85 selection:bg-lagoon/35',
        'file:mr-3 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-sea-ink',
        // `.glass-well` sets the border and shadow, so states need `!` or an outline.
        'focus-visible:border-lagoon-deep! focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-lagoon-deep focus-visible:outline-solid',
        'disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none!',
        'aria-invalid:border-coral-deep! aria-invalid:bg-coral/10! aria-invalid:outline-coral-deep',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
