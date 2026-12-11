import { useId } from 'react'

import { Card } from '#/components/ui/card'
import { cn } from '#/lib/utils'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** The look of a small glassy bead of water; the caller sets its colour. */
export const beadClassName =
  'grid size-10 shrink-0 place-items-center rounded-full border border-white/40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.7),inset_0_-3px_5px_rgba(6,34,30,0.14),0_2px_6px_rgba(6,34,30,0.12)] dark:border-white/10 dark:shadow-[inset_0_1px_1px_rgba(194,247,238,0.3),inset_0_-3px_5px_rgba(0,0,0,0.3)]'

/** A thin sheet of glass on a section's card. */
export const sheetClassName =
  'rounded-[20px] border border-(--line) bg-lagoon/8 shadow-[inset_0_1px_0_var(--inset-glint)]'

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
      <div className="flex items-start gap-3 px-1">
        <span className={cn(beadClassName, 'bg-lagoon/25 text-lagoon-deep')}>
          <Icon className="size-[1.125rem]" />
        </span>
        <div className="min-w-0 flex-1 pt-1.5">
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
      {children ? <div className="mt-5 px-1">{children}</div> : null}
    </Card>
  )
}
