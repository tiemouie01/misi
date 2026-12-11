import { Switch as SwitchPrimitive } from 'radix-ui'

import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { cn } from '#/lib/utils'

import type { ComponentProps } from 'react'

function Switch({
  className,
  size = 'default',
  ...props
}: ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: 'sm' | 'default'
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        'peer group/switch relative inline-flex shrink-0 items-center rounded-full p-0.5 shadow-[inset_0_1.5px_3px_var(--well-shade),0_1px_0_var(--inset-glint)] transition-colors outline-none',
        "after:absolute after:-inset-3 after:content-['']",
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lagoon focus-visible:outline-solid',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'data-[size=default]:h-6 data-[size=default]:w-11',
        'data-[size=sm]:h-5 data-[size=sm]:w-9',
        'data-[state=checked]:bg-lagoon-deep data-[state=unchecked]:bg-sea-ink/30',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        data-glass-host=""
        className={cn(
          'pointer-events-none block rounded-full bg-white shadow-sm transition-transform duration-200',
          'group-data-[size=default]/switch:h-5 group-data-[size=default]/switch:w-6 group-data-[size=sm]/switch:h-4 group-data-[size=sm]/switch:w-5',
          'group-data-[size=default]/switch:data-[state=checked]:translate-x-4 group-data-[size=sm]/switch:data-[state=checked]:translate-x-3',
        )}
      >
        <GlassLayer
          material="tinted"
          trigger="[data-slot=switch]"
          pull={false}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}

export { Switch }
