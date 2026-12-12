'use client'

import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { createContext, useContext } from 'react'

import { GlassLens } from '#/components/liquid-glass/glass-lens'
import {
  LensHighlight,
  lensItemClassName,
  toggleVariants,
} from '#/components/ui/toggle'
import { cn } from '#/lib/utils'

import type { VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'

type ToggleGroupVariants = VariantProps<typeof toggleVariants>

const ToggleGroupContext = createContext<
  ToggleGroupVariants & { value?: string }
>({
  size: 'default',
  variant: 'default',
})

/**
 * A segmented pill, styled like `TabsList`. Single and controlled (`value`), the
 * selection travels as a liquid glass lens.
 */
function ToggleGroup({
  className,
  variant,
  size,
  children,
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Root> & ToggleGroupVariants) {
  const value = props.type === 'single' ? props.value : undefined
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-glass-host={value === undefined ? undefined : ''}
      className={cn(
        'relative isolate inline-flex w-fit items-center gap-0.5 rounded-full bg-(--track) p-1',
        className,
      )}
      {...props}
    >
      {/* The lens must be the group's first child. */}
      {value !== undefined && <GlassLens value={value} />}
      <ToggleGroupContext.Provider value={{ variant, size, value }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Item> & ToggleGroupVariants) {
  const context = useContext(ToggleGroupContext)

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant ?? variant}
      data-size={context.size ?? size}
      className={cn(
        toggleVariants({
          variant: context.variant ?? variant,
          size: context.size ?? size,
        }),
        'min-w-0 focus-visible:z-10',
        context.value !== undefined && lensItemClassName,
        className,
      )}
      {...props}
    >
      <LensHighlight selected={props.value === context.value}>
        {children}
      </LensHighlight>
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
