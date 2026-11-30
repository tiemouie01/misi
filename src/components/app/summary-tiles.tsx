import { Link } from '@tanstack/react-router'
import { ChevronRight, CircleCheck, TriangleAlert } from 'lucide-react'
import { useState } from 'react'

import { SpendingSheet } from '#/components/app/spending-sheet'
import { Card } from '#/components/ui/card'
import { Progress } from '#/components/ui/progress'
import { formatK, formatKCompact } from '#/lib/app-data'
import { cn } from '#/lib/utils'

import type { CycleSpend } from '../../../shared/cycle-spend'

export type SpendingPace = 'none' | 'on-track' | 'slow' | 'fast' | 'over'

/** Compares the share of the plan spent with the share of the month gone. */
export function spendingPace({
  spendingLimit,
  totalSpent,
  dayNumber,
  totalDays,
}: {
  spendingLimit: number
  totalSpent: number
  dayNumber: number
  totalDays: number
}): SpendingPace {
  if (spendingLimit <= 0 || totalSpent <= 0) return 'none'
  if (totalSpent > spendingLimit) return 'over'
  const spentPct = (totalSpent / spendingLimit) * 100
  const timePct = (dayNumber / Math.max(1, totalDays)) * 100
  if (spentPct > timePct + 5) return 'fast'
  if (spentPct < timePct - 5) return 'slow'
  return 'on-track'
}

const PACE_COPY: Record<Exclude<SpendingPace, 'none'>, string> = {
  'on-track': 'On track',
  slow: 'Spending slowly',
  fast: 'Spending a bit fast',
  over: 'Over your plan',
}

/** The pace status; with `onOpen` it's also the way into the chart. */
function PaceChip({
  pace,
  onOpen,
}: {
  pace: SpendingPace
  onOpen?: () => void
}) {
  if (pace === 'none') return null
  const warn = pace === 'fast' || pace === 'over'
  const Icon = warn ? TriangleAlert : CircleCheck
  const Chip = onOpen ? 'button' : 'span'
  return (
    <Chip
      {...(onOpen
        ? {
            type: 'button' as const,
            onClick: onOpen,
            'aria-haspopup': 'dialog' as const,
          }
        : {})}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-bold text-sea-ink',
        pace === 'over' ? 'bg-coral/30' : warn ? 'bg-sun/30' : 'bg-lagoon/22',
        onOpen &&
          'transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-lagoon/55 focus-visible:outline-none',
      )}
    >
      <Icon
        className={cn(
          'size-3.5',
          pace === 'over' ? 'text-coral' : warn ? 'text-sun' : 'text-lagoon',
        )}
        strokeWidth={2.4}
      />
      {PACE_COPY[pace]}
      {onOpen ? (
        <ChevronRight className="-mr-1 size-3.5 opacity-70" strokeWidth={2.4} />
      ) : null}
    </Chip>
  )
}

/** A compact amount for tight tiles; the exact figure stays on hover and for
    screen readers. */
function CompactMoney({
  value,
  formatMoney,
}: {
  value: number
  formatMoney?: (kwacha: number) => string
}) {
  const exact = (formatMoney ?? formatK)(value)
  const compact = (formatMoney ?? formatKCompact)(value)
  if (compact === exact) return <>{exact}</>
  return (
    <span title={exact}>
      <span aria-hidden>{compact}</span>
      <span className="sr-only">{exact}</span>
    </span>
  )
}

function netWorthBreakdown({
  totalInAccounts,
  accountCount,
  youOwe,
  owedToYou,
  formatMoney = formatKCompact,
}: {
  totalInAccounts: number
  accountCount: number
  youOwe: number
  owedToYou: number
  formatMoney?: (kwacha: number) => string
}) {
  if (youOwe <= 0 && owedToYou <= 0) {
    return `Across ${accountCount} ${accountCount === 1 ? 'account' : 'accounts'}`
  }
  const parts = [`${formatMoney(totalInAccounts)} in accounts`]
  if (youOwe > 0) parts.push(`you owe ${formatMoney(youOwe)}`)
  if (owedToYou > 0) parts.push(`owed to you ${formatMoney(owedToYou)}`)
  return parts.join(' · ')
}

interface SummaryTilesProps {
  spendingLeft: number
  spendingLimit: number
  totalSpent: number
  perDay: number
  daysRemaining: number
  paydayLabel: string
  /** This cycle's day-by-day spending; when given, the pace chip and the
      per-day tile open its chart. */
  spend?: CycleSpend
  pace: SpendingPace
  totalInAccounts: number
  accountCount: number
  youOwe: number
  owedToYou: number
  /** Formats kwacha figures, e.g. in dollars. Defaults to kwacha. */
  formatMoney?: (kwacha: number) => string
}

export function SummaryTiles({
  spendingLeft,
  spendingLimit,
  totalSpent,
  perDay,
  daysRemaining,
  paydayLabel,
  spend,
  pace,
  totalInAccounts,
  accountCount,
  youOwe,
  owedToYou,
  formatMoney,
}: SummaryTilesProps) {
  const money = formatMoney ?? formatK
  const hasPlan = spendingLimit > 0
  const netWorth = totalInAccounts - youOwe + owedToYou
  const [chartOpen, setChartOpen] = useState(false)
  const openChart = spend && hasPlan ? () => setChartOpen(true) : undefined

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
      {/* The main number sits straight on the app's teal ground, not in a
          card, so it reads first. */}
      <section className="col-span-2 flex flex-col justify-center gap-3 py-1 xl:col-span-1 xl:pr-4">
        <h2 className="text-[0.95rem] font-semibold text-sea-ink-soft">
          Left to spend until payday, {paydayLabel}
        </h2>
        {hasPlan ? (
          <>
            <p className="text-[2.75rem] leading-none font-extrabold tracking-tight sm:text-6xl">
              {money(spendingLeft)}
            </p>
            {/* Water that drains as money is spent. */}
            <Progress
              variant="water"
              value={Math.max(0, spendingLeft)}
              max={spendingLimit}
              aria-label="Money left of this month's plan"
              className={cn(
                'bg-white/16 dark:bg-lagoon-deep/12',
                pace === 'fast' && '[--water:var(--sun)]',
              )}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="text-sm text-sea-ink-soft tabular-nums">
                {money(totalSpent)} spent · Plan: {money(spendingLimit)}
              </p>
              <PaceChip pace={pace} onOpen={openChart} />
            </div>
          </>
        ) : (
          <>
            <p className="text-[2.75rem] leading-none font-extrabold tracking-tight sm:text-6xl">
              {money(0)}
            </p>
            <p className="text-sm text-sea-ink-soft">
              You haven't planned this month's spending yet.{' '}
              <Link
                to="/app/budget"
                className="font-bold text-sea-ink! underline"
              >
                Make a plan
              </Link>
            </p>
          </>
        )}
      </section>

      <Card
        variant="panel"
        className={cn(
          '@container relative gap-1.5 p-4 sm:gap-2 sm:p-5',
          openChart && 'transition hover:brightness-[0.98]',
        )}
      >
        <h2 className="pr-5 text-sm font-semibold text-sea-ink-soft sm:text-[0.95rem]">
          You can spend about
        </h2>
        {openChart ? (
          // The whole tile is the target; the chevron says it opens something.
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label="See this cycle's spending"
            onClick={openChart}
            className="absolute inset-0 rounded-[inherit] focus-visible:ring-2 focus-visible:ring-lagoon/55 focus-visible:outline-none"
          >
            <ChevronRight
              aria-hidden
              className="absolute top-4 right-3.5 size-4 text-sea-ink-soft sm:top-5 sm:right-4"
            />
          </button>
        ) : null}
        <p className="text-[clamp(1.125rem,15cqi,1.5rem)] leading-tight font-extrabold sm:text-[clamp(1.5rem,15cqi,2rem)]">
          <CompactMoney value={perDay} formatMoney={formatMoney} />{' '}
          <span className="text-sm font-bold text-sea-ink-soft sm:text-base">
            a day
          </span>
        </p>
        <p className="text-[0.8rem] text-sea-ink-soft sm:text-sm">
          {daysRemaining > 1
            ? `for the next ${daysRemaining} days`
            : daysRemaining === 1
              ? 'for the last day'
              : 'Payday is today'}
        </p>
      </Card>

      <Card variant="panel" className="@container gap-1.5 p-4 sm:gap-2 sm:p-5">
        <h2 className="text-sm font-semibold text-sea-ink-soft sm:text-[0.95rem]">
          Net worth
        </h2>
        <p
          className={cn(
            'text-[clamp(1.125rem,15cqi,1.5rem)] leading-tight font-extrabold sm:text-[clamp(1.5rem,15cqi,2rem)]',
            netWorth < 0 && 'text-coral-deep',
          )}
        >
          <CompactMoney value={netWorth} formatMoney={formatMoney} />
        </p>
        <p className="text-[0.8rem] text-sea-ink-soft sm:text-sm">
          {netWorthBreakdown({
            totalInAccounts,
            accountCount,
            youOwe,
            owedToYou,
            formatMoney,
          })}
        </p>
      </Card>

      {spend && hasPlan ? (
        <SpendingSheet
          open={chartOpen}
          onOpenChange={setChartOpen}
          spend={spend}
          plan={spendingLimit}
          tone={pace === 'over' ? 'over' : pace === 'fast' ? 'fast' : 'calm'}
        />
      ) : null}
    </div>
  )
}
