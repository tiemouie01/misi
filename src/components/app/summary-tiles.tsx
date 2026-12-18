import { Link } from '@tanstack/react-router'
import {
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Landmark,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { MisiWaveLive } from '#/components/mascot/misi-wave-live'
import type { WaveHandle } from '#/components/mascot/misi-wave-live'
import { transactionLogged } from '#/lib/use-quick-add-sheet'
import { GlassTile } from '#/components/app/home-glass'
import { SpendingSheet } from '#/components/app/spending-sheet'
import { Button } from '#/components/ui/button'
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
  const content = (
    <>
      <Icon
        className={cn(
          'size-3.5',
          pace === 'over'
            ? 'text-coral'
            : warn
              ? 'text-sun'
              : 'text-(--water-light)',
        )}
        strokeWidth={2.4}
      />
      {PACE_COPY[pace]}
    </>
  )
  if (!onOpen) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-bold text-sea-ink',
          pace === 'over' ? 'bg-coral/30' : warn ? 'bg-sun/30' : 'bg-lagoon/22',
        )}
      >
        {content}
      </span>
    )
  }
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      {content}
      <ChevronRight className="-mr-1 size-3.5 opacity-70" strokeWidth={2.4} />
    </Button>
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
  const wave = useRef<WaveHandle>(null)
  const level = hasPlan ? spendingLeft / spendingLimit : 1
  useEffect(() => {
    function reactToSave(event: Event) {
      if (!(event instanceof CustomEvent)) return
      if (event.detail === 'expense') wave.current?.play('dip')
      if (event.detail === 'income') wave.current?.play('swell')
    }
    window.addEventListener(transactionLogged, reactToSave)
    return () => window.removeEventListener(transactionLogged, reactToSave)
  }, [])
  const netWorth = totalInAccounts - youOwe + owedToYou
  const [chartOpen, setChartOpen] = useState(false)
  const openChart = spend && hasPlan ? () => setChartOpen(true) : undefined

  const balance = money(hasPlan ? spendingLeft : 0)
  const payday = (
    <>
      <CalendarDays aria-hidden className="size-4 text-(--water-foam)" />
      Payday {paydayLabel}
    </>
  )
  const paceChip = hasPlan && <PaceChip pace={pace} onOpen={openChart} />

  const balanceClass = cn(
    'text-[clamp(1.75rem,13cqi,4.5rem)] leading-none font-extrabold tracking-[-0.045em] wrap-anywhere tabular-nums',
    hasPlan && spendingLeft < 0
      ? 'text-[color-mix(in_oklab,var(--coral),white_45%)]'
      : 'text-(--water-foam)',
  )

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_23rem] xl:grid-rows-2 xl:gap-x-6">
      {/* The main number, on the biggest pane, over a tube of water. */}
      <GlassTile className="@container col-span-2 justify-center gap-3 p-5 sm:gap-5 sm:p-8 xl:col-span-1 xl:row-span-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col items-start gap-x-3 gap-y-1 sm:flex-row sm:flex-wrap sm:items-center">
            <h2 className="font-display text-[1.1875rem] font-semibold tracking-tight text-sea-ink sm:text-xl">
              Left to spend
            </h2>
            <p
              className={cn(balanceClass, 'max-w-full leading-[1.1] sm:hidden')}
              style={{
                fontSize: `clamp(1.375rem, ${Math.min(12.4, 108 / balance.length)}cqi, 2.625rem)`,
              }}
            >
              {balance}
            </p>
            <span className="hidden items-center gap-1.5 rounded-full border border-(--chip-line) bg-(--water-light)/10 px-3 py-1 text-sm font-semibold text-sea-ink-soft sm:inline-flex">
              {payday}
            </span>
          </div>
          <MisiWaveLive
            ref={wave}
            className="shrink-0 max-sm:[--wave-width:min(24.2cqi,82px)] lg:[--wave-width:68px]"
            size={48}
            level={level}
            mood={level < 0 ? 'choppy' : level <= 0.15 ? 'low' : 'idle'}
          />
        </div>
        {hasPlan ? (
          <>
            <div className="hidden flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:flex">
              <p className={balanceClass}>{balance}</p>
              {paceChip}
            </div>
            {/* Water that drains as money is spent. */}
            <Progress
              variant="water"
              value={Math.max(0, spendingLeft)}
              max={spendingLimit}
              aria-label="Money left of this month's plan"
              className={cn(
                'h-4 bg-black/25 shadow-[inset_0_2px_5px_rgba(0,0,0,0.3),0_1px_0_rgba(255,255,255,0.16)] sm:h-5',
                pace === 'fast'
                  ? '[--water:var(--sun)]'
                  : '[--water:var(--water-light)]',
              )}
            />
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-sea-ink-soft tabular-nums">
              <span>
                <strong className="text-sea-ink">{money(totalSpent)}</strong>{' '}
                spent
              </span>
              <span>
                Plan{' '}
                <strong className="text-sea-ink">{money(spendingLimit)}</strong>
              </span>
            </div>
          </>
        ) : (
          <>
            <p className={cn(balanceClass, 'hidden sm:block')}>{balance}</p>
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 sm:hidden">
          <span className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-sea-ink-soft">
            {payday}
          </span>
          {paceChip}
        </div>
      </GlassTile>

      <GlassTile
        className={cn(
          '@container relative gap-1.5 p-4 sm:p-5 xl:justify-center',
          openChart && 'transition-[filter] hover:brightness-110',
        )}
      >
        <h2 className="pr-5 text-sm font-semibold text-sea-ink-soft sm:text-[0.95rem]">
          Daily estimate
        </h2>
        {openChart ? (
          // The whole tile is the target; the chevron says it opens something.
          <Button
            variant="ghost"
            type="button"
            aria-haspopup="dialog"
            aria-label="See this cycle's spending"
            onClick={openChart}
            className="absolute inset-0 z-10 h-full w-full rounded-[inherit] hover:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-lagoon"
          >
            <ChevronRight
              aria-hidden
              className="absolute top-4 right-3.5 size-4 text-(--water-foam) sm:top-5 sm:right-4"
            />
          </Button>
        ) : null}
        <p className="text-[clamp(1.125rem,15cqi,1.5rem)] leading-tight font-extrabold tracking-tight wrap-anywhere tabular-nums sm:text-[clamp(1.5rem,15cqi,2rem)]">
          <CompactMoney value={perDay} formatMoney={formatMoney} />
        </p>
        <p className="text-[0.8rem] text-sea-ink-soft sm:text-sm">
          {daysRemaining > 1
            ? `${daysRemaining} days left`
            : daysRemaining === 1
              ? '1 day left'
              : 'Payday is today'}
        </p>
      </GlassTile>

      <GlassTile className="@container relative gap-1.5 p-4 sm:p-5 xl:justify-center">
        <h2 className="text-sm font-semibold text-sea-ink-soft sm:text-[0.95rem]">
          Net worth
          <Landmark
            aria-hidden
            className="absolute top-5 right-5 hidden size-4 text-(--water-foam) @3xs:block"
          />
        </h2>
        <p
          className={cn(
            'text-[clamp(1.125rem,15cqi,1.5rem)] leading-tight font-extrabold tracking-tight wrap-anywhere tabular-nums sm:text-[clamp(1.5rem,15cqi,2rem)]',
            netWorth < 0 && 'text-[color-mix(in_oklab,var(--coral),white_45%)]',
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
      </GlassTile>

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
