'use client'

import { Tabs as TabsPrimitive } from 'radix-ui'
import { createContext, useContext } from 'react'

import { GlassLens } from '#/components/liquid-glass/glass-lens'
import { LensHighlight, lensItemClassName } from '#/components/ui/toggle'
import { cn } from '#/lib/utils'

import type { ComponentProps } from 'react'

/** The selected tab, for the glass lens that travels to it. */
const TabsValue = createContext<string | undefined>(undefined)

/** Controlled (`value`), the selection travels as a liquid glass lens. */
function Tabs({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsValue value={props.value}>
      <TabsPrimitive.Root
        data-slot="tabs"
        className={cn('flex flex-col gap-2', className)}
        {...props}
      />
    </TabsValue>
  )
}

function TabsList({
  className,
  children,
  ...props
}: ComponentProps<typeof TabsPrimitive.List>) {
  const value = useContext(TabsValue)
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-glass-host={value === undefined ? undefined : ''}
      className={cn(
        'relative isolate inline-flex h-10 w-fit items-center justify-center rounded-full bg-(--track) p-1 text-sea-ink-soft',
        className,
      )}
      {...props}
    >
      {/* The lens must be the list's first child. */}
      {value !== undefined && <GlassLens value={value} />}
      {children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const value = useContext(TabsValue)
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-sea-ink-soft outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
        lensItemClassName,
        className,
      )}
      {...props}
    >
      <LensHighlight selected={props.value === value}>{children}</LensHighlight>
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        'flex-1 outline-none focus-visible:ring-2 focus-visible:ring-lagoon/40',
        className,
      )}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
