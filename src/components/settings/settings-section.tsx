import { useId } from 'react'

import { Bead } from '#/components/debts/glass-list'
import { Card } from '#/components/ui/card'
import { cn } from '#/lib/utils'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** A thin sheet of glass on a section's card. */
export const sheetClassName =
  'rounded-[20px] border border-(--chip-line) bg-(--chip-bg) shadow-[inset_0_1px_0_var(--inset-glint),0_2px_5px_var(--well-shade)]'

/** The glass card every settings section sits in: an icon and title to scan
 * by, an optional one-line explanation, then the section's controls. */
export function SettingsSection({
  title,
  icon: Icon,
  description,
  glass = true,
  className,
  children,
}: {
  title: string
  icon: LucideIcon
  description?: string
  /** Real glass; turn it off for a section that can grow tall. */
  glass?: boolean
  className?: string
  children?: ReactNode
}) {
  const titleId = useId()

  return (
    <Card
      role="region"
      variant="panel"
      glass={glass}
      aria-labelledby={titleId}
      className={cn('min-w-0 gap-0 p-4 sm:p-6', className)}
    >
      <div className="flex items-center gap-3">
        <Bead color="var(--lagoon)" className="text-lagoon-deep">
          <Icon className="size-[1.125rem]" />
        </Bead>
        <div className="min-w-0 flex-1">
          <h2
            id={titleId}
            className="font-display text-xl leading-tight font-bold tracking-tight text-sea-ink"
          >
            {title}
          </h2>
          {description ? (
            <p className="mt-1 text-sm text-sea-ink-soft">{description}</p>
          ) : null}
        </div>
      </div>
      {children ? (
        <div className="mt-4 border-t border-(--line) pt-4">{children}</div>
      ) : null}
    </Card>
  )
}
