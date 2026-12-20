import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Check,
  CircleAlert,
  Circle,
  CircleCheck,
  Pencil,
  Plus,
  ReceiptText,
  Target,
  TrendingUp,
  WalletCards,
} from 'lucide-react'
import { useRef, useState } from 'react'

import { CurrencyToggle } from '#/components/app/currency-toggle'
import { GlassTile } from '#/components/app/home-glass'
import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card } from '#/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Progress } from '#/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { cn } from '#/lib/utils'
import {
  hasPreviousSpend,
  seedCycleBudgetsFromPrevious,
  spendingLimitForPlans,
} from '../../../shared/budget-rollover'
import {
  computeBudgetAllocation,
  evaluateCategoryBudget,
  resolveSavingsTarget,
} from '../../../shared/budget-summary'
import { roundMoney } from '../../../shared/fx'
import { incomeSourceStatus } from '../../../shared/income'
import { OneOffIncomeDialog } from './one-off-income-dialog'
import { SpendingSplit } from './spending-split'
import { OVER_TEXT, TRAY, TUBE } from './tube'

import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'
import type {
  BudgetCategoryPlan,
  BudgetCategoryStatus,
  BudgetCycle,
  BudgetGroup,
  BudgetHistoryRow,
  BudgetIncomeSourcePlan,
  BudgetPageProps,
  BudgetPlanUpdate,
  BudgetTab,
} from './types'

type SavingsTargetMode = 'rates' | 'custom'

interface BudgetDraft {
  spendingLimit: string
  savingsTargetMode: SavingsTargetMode
  savingsTarget: string
  categoryPlans: Record<string, string>
}

interface CategoryInsight {
  remaining: number
  spentPercent: number
  incomePercent: number
  status: BudgetCategoryStatus
  statusLabel: string
  forecast: string
  projected: number | null
}

const GROUPS: readonly BudgetGroup[] = ['needs', 'wants']

const GROUP_META: Record<BudgetGroup, { label: string; color: string }> = {
  needs: { label: 'Needs', color: 'var(--lagoon-deep)' },
  wants: { label: 'Wants', color: 'var(--coral)' },
}

/** Lagoon fill for Progress on cards and on the ground, like home. */
const LAGOON_PROGRESS =
  '[&_[data-slot=progress-indicator]]:bg-none [&_[data-slot=progress-indicator]]:bg-lagoon'

/** The cycle picker's glass: dark water, so its white text reads. */
const PICKER_GLASS: GlassOptics = {
  dark: { tintColor: 'var(--water-deep)', tint: 0.4 },
  inner: 0.3,
  shadow: 0.5,
}

const budgetNumberFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
})

/** Formats a kwacha figure for display, possibly in another currency. */
export type BudgetMoney = (kwacha: number) => string

export function formatBudgetMoney(value: number, currency = 'K') {
  const amount = Number.isFinite(value) ? value : 0
  const sign = amount < 0 ? '−' : ''
  return `${sign}${currency}${budgetNumberFormat.format(roundMoney(Math.abs(amount)))}`
}

export function formatBudgetPercent(value: number, digits = 0) {
  if (!Number.isFinite(value)) return '0%'
  if (digits === 0 && value > 0 && value < 1) return '<1%'
  return `${value.toFixed(digits)}%`
}

function clampPercent(value: number) {
  return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0))
}

function positiveAmount(value: number | undefined) {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0
}

function groupTotal(
  categories: readonly BudgetCategoryPlan[],
  group: BudgetGroup,
) {
  return categories.reduce(
    (total, category) =>
      category.group === group
        ? total + positiveAmount(category.planned)
        : total,
    0,
  )
}

function cycleSavingsTarget(cycle: BudgetCycle) {
  return resolveSavingsTarget({
    customSavingsTarget: cycle.customSavingsTarget,
    incomePlans: cycle.incomeSources,
  })
}

function editableCategories(cycle: BudgetCycle) {
  return cycle.categories.filter((category) => !category.archived)
}

function hasPreviousCycle(cycle: BudgetCycle) {
  return cycle.previousActualSpending !== undefined
}

function canApplyPreviousSpend(cycle: BudgetCycle) {
  return hasPreviousSpend({
    previousActualSpending: cycle.previousActualSpending,
    categorySpent: editableCategories(cycle).map((category) =>
      positiveAmount(category.previousSpent),
    ),
  })
}

function applyPreviousSpend(
  cycle: BudgetCycle,
  draft: BudgetDraft,
): BudgetDraft {
  const seeded = seedCycleBudgetsFromPrevious({
    categories: editableCategories(cycle).map((category) => ({
      categoryId: category.id,
      spent: positiveAmount(category.previousSpent),
      planned: parseAmount(draft.categoryPlans[category.id] ?? ''),
    })),
    previousActualSpending: positiveAmount(cycle.previousActualSpending),
    previousSpendingLimit: parseAmount(draft.spendingLimit),
  })

  return {
    ...draft,
    spendingLimit: String(seeded.spendingLimit),
    categoryPlans: Object.fromEntries(
      seeded.categoryPlans.map((plan) => [
        plan.categoryId,
        String(plan.plannedAmount),
      ]),
    ),
  }
}

function createDraft(
  cycle: BudgetCycle,
  options?: { savingsMode?: SavingsTargetMode },
): BudgetDraft {
  const categories = editableCategories(cycle)
  const savings = cycleSavingsTarget(cycle)
  const categoryPlans = Object.fromEntries(
    categories.map((category) => [
      category.id,
      String(Math.max(0, Math.round(category.planned))),
    ]),
  )
  return {
    spendingLimit: String(
      spendingLimitForPlans(
        cycle.spendingLimit,
        categories.map((category) => category.planned),
      ),
    ),
    savingsTargetMode:
      options?.savingsMode ?? (savings.isCustom ? 'custom' : 'rates'),
    savingsTarget: String(Math.max(0, Math.round(savings.target))),
    categoryPlans,
  }
}

function parseAmount(value: string) {
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 ? amount : 0
}

function parseStrictAmount(value: string): number | null {
  if (value.trim() === '') return null
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

function getCategoryInsight(
  category: BudgetCategoryPlan,
  cycle: BudgetCycle,
  expectedIncome: number,
  money: BudgetMoney,
): CategoryInsight {
  const planned = positiveAmount(category.planned)
  const spent = positiveAmount(category.spent)
  const incomePercent =
    expectedIncome > 0 ? (planned / expectedIncome) * 100 : 0
  const elapsed = positiveAmount(cycle.daysElapsed)
  const totalDays = positiveAmount(cycle.totalDays)
  const hasPace = elapsed > 0 && totalDays > 0
  const result = evaluateCategoryBudget({
    planned,
    spent,
    daysElapsed: cycle.daysElapsed,
    totalDays: cycle.totalDays,
    isClosed: cycle.isClosed,
  })

  const statusLabels: Record<BudgetCategoryStatus, string> = {
    'on-track': 'On track',
    watch: 'Watch',
    'over-budget': 'Over budget',
    'not-started': 'Not started',
  }

  let forecast: string
  switch (result.forecastKind) {
    case 'over-unplanned':
      forecast = `Over by ${money(spent)}`
      break
    case 'no-plan':
      forecast = 'No plan set for this category'
      break
    case 'over-planned':
      forecast = `Over by ${money(spent - planned)}`
      break
    case 'closed-empty':
      forecast = 'Nothing spent'
      break
    case 'closed-exact':
      forecast = 'Right on plan'
      break
    case 'closed-left':
      forecast = `Finished with ${money(result.remaining)} left`
      break
    case 'used-up':
      forecast = 'Budget used up — nothing left'
      break
    case 'watch-days':
      forecast = `Likely runs out in ~${result.daysUntilLimit} day${result.daysUntilLimit === 1 ? '' : 's'}`
      break
    case 'watch-fast':
      forecast = 'Spending is moving faster than plan'
      break
    case 'open-empty':
      forecast = hasPace ? 'Ready when you need it' : 'No spending yet'
      break
    case 'on-pace-left':
      forecast = `On pace to finish with ${money(planned - (result.projected ?? 0))} left`
      break
    case 'on-track':
      forecast = 'On track for this cycle'
      break
  }

  return {
    remaining: result.remaining,
    spentPercent: result.spentPercent,
    incomePercent,
    status: result.status,
    statusLabel: statusLabels[result.status],
    forecast,
    projected: result.projected,
  }
}

function statusBadgeVariant(status: BudgetCategoryStatus) {
  if (status === 'on-track') return 'success' as const
  if (status === 'over-budget') return 'destructive' as const
  if (status === 'watch') return 'default' as const
  return 'secondary' as const
}

function BudgetHero({
  cycle,
  totalSpent,
  money,
}: {
  cycle: BudgetCycle
  totalSpent: number
  money: BudgetMoney
}) {
  const spendingLimit = positiveAmount(cycle.spendingLimit)
  const remaining = spendingLimit - totalSpent
  const over = remaining < 0
  const spentPercent =
    spendingLimit > 0 ? (totalSpent / spendingLimit) * 100 : 0
  const dayLabel =
    cycle.daysElapsed !== undefined && cycle.totalDays !== undefined
      ? `Day ${Math.max(0, Math.round(cycle.daysElapsed))} of ${Math.max(0, Math.round(cycle.totalDays))}`
      : (cycle.rangeLabel ?? 'Payday cycle')

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-sea-ink-soft sm:text-base">
          {over ? 'Over your spending limit by' : 'Left to spend this cycle'}
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-(--chip-bg) px-2.5 py-1 text-[0.8rem] font-bold text-sea-ink shadow-[inset_0_1px_0_var(--chip-line)]">
          <CalendarDays className="size-3.5 text-lagoon" aria-hidden="true" />
          {dayLabel}
        </span>
      </div>
      <p
        className={cn(
          'font-display text-[clamp(2rem,8vw,3.75rem)] leading-none font-bold tracking-tight wrap-anywhere tabular-nums',
          over && OVER_TEXT,
        )}
      >
        {money(Math.abs(remaining))}
      </p>
      {/* Water that drains as money is spent; empty, on a coral track, once
          over the limit. */}
      <Progress
        variant="water"
        value={Math.max(0, remaining)}
        max={Math.max(spendingLimit, 1)}
        aria-label="Money left of the spending limit"
        aria-valuetext={`${formatBudgetPercent(Math.max(0, 100 - spentPercent))} of the spending limit left`}
        className={cn(
          TUBE,
          'h-4 bg-lagoon-deep/12',
          over && 'bg-coral/30 dark:bg-coral/30',
        )}
      />
      <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm text-sea-ink-soft tabular-nums">
        <span>
          {money(totalSpent)} spent ({formatBudgetPercent(spentPercent)})
        </span>
        <span>{money(spendingLimit)} limit</span>
      </p>
    </section>
  )
}

function StatTile({
  label,
  badge,
  value,
  detail,
  warn,
}: {
  label: string
  badge?: ReactNode
  value: string
  detail: ReactNode
  warn?: boolean
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 py-3 last:pb-0 @2xl:flex @2xl:flex-col @2xl:px-5 @2xl:py-0 @2xl:first:pl-0 @2xl:last:pr-0">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-sea-ink-soft">
        {warn && (
          <CircleAlert
            className={cn('size-4 shrink-0', OVER_TEXT)}
            aria-hidden="true"
          />
        )}
        {label}
        {badge}
      </h2>
      <p
        className={cn(
          'text-right text-lg leading-tight font-bold tracking-tight wrap-anywhere tabular-nums @2xl:text-left @2xl:text-2xl @4xl:text-3xl',
          warn && OVER_TEXT,
        )}
      >
        {value}
      </p>
      <p className="col-span-2 text-[0.8rem] text-sea-ink-soft wrap-anywhere sm:text-sm">
        {detail}
      </p>
    </div>
  )
}

function CardHeading({
  title,
  description,
  action,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-1">
      <div className="min-w-0">
        <h2 className="font-display text-xl font-bold tracking-tight text-sea-ink">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-sm text-sea-ink-soft">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  )
}

function AllocationCard({
  cycle,
  money,
  onShowTrends,
}: {
  cycle: BudgetCycle
  money: BudgetMoney
  onShowTrends: () => void
}) {
  const needs = groupTotal(cycle.categories, 'needs')
  const wants = groupTotal(cycle.categories, 'wants')
  const { target: savings } = cycleSavingsTarget(cycle)
  const spendingLimit = positiveAmount(cycle.spendingLimit)
  const allocation = computeBudgetAllocation({
    expectedIncome: cycle.expectedIncome,
    spendingLimit,
    needsPlanned: needs,
    wantsPlanned: wants,
    plannedSavings: savings,
  })
  const { expectedIncome, unallocated } = allocation
  const segmentMeta = {
    needs: { label: 'Needs', color: 'var(--lagoon-deep)' },
    wants: { label: 'Wants', color: 'var(--coral)' },
    otherSpending: { label: 'Other spending', color: 'var(--lagoon)' },
    savings: { label: 'Savings', color: 'var(--palm)' },
    unallocated: {
      label: unallocated < 0 ? 'Planned too much' : 'Not planned yet',
      color: unallocated < 0 ? 'var(--coral-deep)' : 'var(--sun)',
    },
  } as const
  const segments = allocation.segments.map((segment) => ({
    ...segment,
    ...segmentMeta[segment.key],
  }))
  const barBase = Math.max(
    expectedIncome,
    segments.reduce((sum, segment) => sum + segment.amount, 0),
  )

  return (
    <Card variant="panel" glass className="min-w-0 gap-4 p-4 sm:p-5">
      <CardHeading
        title="Where your income goes"
        action={
          <p
            className={cn(
              'shrink-0 pt-1 text-sm font-bold tabular-nums',
              unallocated < 0 ? OVER_TEXT : 'text-sea-ink-soft',
            )}
          >
            {unallocated < 0
              ? `${money(Math.abs(unallocated))} over`
              : `${money(unallocated)} free`}
          </p>
        }
      />

      <div
        className={cn(TUBE, 'mx-1 flex h-4 gap-0.5 p-0.5')}
        role="img"
        aria-label={`Income allocation: ${segments
          .map((segment) => `${segment.label} ${money(segment.amount)}`)
          .join(', ')}`}
      >
        {barBase > 0
          ? segments.map((segment) => {
              const width = clampPercent((segment.amount / barBase) * 100)
              if (width === 0) return null
              return (
                <span
                  key={segment.key}
                  className="h-full min-w-1 rounded-full transition-[width] duration-300"
                  style={{ width: `${width}%`, backgroundColor: segment.color }}
                  title={`${segment.label}: ${money(segment.amount)}`}
                />
              )
            })
          : null}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-1">
        {segments.map((segment) => (
          <div key={segment.key} className="flex min-w-0 items-start gap-2.5">
            <span
              className="mt-1.5 size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: segment.color }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-[0.8rem] font-semibold text-sea-ink-soft">
                {segment.label}
              </p>
              <p className="font-bold text-sea-ink tabular-nums">
                {money(segment.amount)}{' '}
                <span className="text-[0.8rem] font-semibold text-sea-ink-soft">
                  {formatBudgetPercent(segment.percent)}
                </span>
              </p>
            </div>
          </div>
        ))}
      </div>
      {expectedIncome === 0 ? (
        <p className="rounded-2xl bg-sun/12 px-3.5 py-3 text-sm font-semibold text-sea-ink-soft">
          Add how much income you expect to see where it goes.
        </p>
      ) : spendingLimit !== needs + wants ? (
        <p className="px-1 text-[0.8rem] text-sea-ink-soft">
          Your needs and wants add up to {money(needs + wants)} of the{' '}
          {money(spendingLimit)} spending limit.
        </p>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="ml-1 self-start max-sm:h-10"
        onClick={onShowTrends}
      >
        See how you’ve split it
        <ArrowRight aria-hidden="true" />
      </Button>
    </Card>
  )
}

/** The cycle's spending over time, then where it went against the plan. */
export function BudgetTrends({
  cycle,
  money,
  spendChart,
}: {
  cycle: BudgetCycle
  money: BudgetMoney
  spendChart?: ReactNode
}) {
  const needs = groupTotal(cycle.categories, 'needs')
  const wants = groupTotal(cycle.categories, 'wants')
  const { target: savings } = cycleSavingsTarget(cycle)
  const unassignedSpending = Math.max(
    0,
    positiveAmount(cycle.spendingLimit) - needs - wants,
  )

  return (
    <div className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:items-start">
      {spendChart ? (
        <Card variant="panel" glass className="min-w-0 gap-4 p-4 sm:p-5">
          <CardHeading title="Spending this cycle" />
          {spendChart}
        </Card>
      ) : null}
      <Card variant="panel" glass className="min-w-0 gap-4 p-4 sm:p-5">
        <CardHeading
          title={cycle.isClosed ? 'Where it went' : 'Where it’s going'}
        />
        <SpendingSplit
          cycle={cycle}
          planned={{
            needs,
            wants,
            savings,
            ...(unassignedSpending > 0 ? { other: unassignedSpending } : {}),
          }}
          formatMoney={money}
        />
      </Card>
    </div>
  )
}

function categoryColor(category: BudgetCategoryPlan) {
  return category.color ?? GROUP_META[category.group].color
}

function CategoryIcon({
  category,
  className,
}: {
  category: BudgetCategoryPlan
  className?: string
}) {
  const Icon = category.icon ?? ReceiptText
  const color = categoryColor(category)
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl shadow-[inset_0_1px_0_var(--inset-glint)]',
        className,
      )}
      style={{
        color,
        background: `linear-gradient(160deg, color-mix(in oklab, ${color} 10%, transparent), color-mix(in oklab, ${color} 24%, transparent))`,
      }}
      aria-hidden="true"
    >
      <Icon className="size-[1.125rem]" />
    </span>
  )
}

function CategoryStatusBadge({ insight }: { insight: CategoryInsight }) {
  const StatusIcon =
    insight.status === 'on-track'
      ? CircleCheck
      : insight.status === 'not-started'
        ? Target
        : CircleAlert
  return (
    <Badge
      variant={statusBadgeVariant(insight.status)}
      className={cn(
        'shrink-0',
        insight.status === 'watch' &&
          'border-sun/35 bg-sun/12 text-[color-mix(in_oklab,var(--sun),var(--sea-ink)_45%)]',
      )}
      aria-label={`${insight.statusLabel}. ${insight.forecast}`}
    >
      <StatusIcon className="size-3" aria-hidden="true" />
      {insight.statusLabel}
    </Badge>
  )
}

/** The spent-of-planned bar and amounts, shared by the row and its sheet. */
function CategorySpend({
  category,
  insight,
  money,
}: {
  category: BudgetCategoryPlan
  insight: CategoryInsight
  money: BudgetMoney
}) {
  const color = categoryColor(category)
  return (
    <>
      <span
        className={cn(TUBE, 'mt-2 block h-2.5 overflow-hidden')}
        role="progressbar"
        aria-label={`${category.name} spent`}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, category.planned)}
        aria-valuenow={Math.min(
          positiveAmount(category.spent),
          positiveAmount(category.planned),
        )}
        aria-valuetext={`${money(category.spent)} of ${money(category.planned)} spent`}
      >
        <span
          className="block h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${clampPercent(insight.spentPercent)}%`,
            backgroundColor:
              insight.status === 'over-budget'
                ? 'var(--coral-deep)'
                : insight.status === 'watch'
                  ? 'var(--sun)'
                  : color,
          }}
        />
      </span>
      <span className="mt-2 flex items-baseline justify-between gap-3 text-[0.8rem] text-sea-ink-soft tabular-nums sm:text-sm">
        <span>
          {money(category.spent)} of {money(category.planned)}
          <span className="max-sm:hidden">
            {' '}
            · {formatBudgetPercent(insight.incomePercent)} of income
          </span>
        </span>
        <span
          className={cn(
            'text-right font-bold',
            insight.remaining < 0 ? OVER_TEXT : 'text-sea-ink',
          )}
        >
          {money(Math.abs(insight.remaining))}{' '}
          {insight.remaining < 0 ? 'over' : 'left'}
        </span>
      </span>
    </>
  )
}

function CategoryForecast({
  insight,
  className,
}: {
  insight: CategoryInsight
  className?: string
}) {
  return (
    <span
      className={cn(
        'mt-1.5 items-center gap-1.5 text-[0.8rem] text-sea-ink-soft',
        className,
      )}
    >
      {insight.status === 'over-budget' ? (
        <ArrowUpRight className="size-3.5 text-coral-deep" aria-hidden="true" />
      ) : insight.status === 'watch' ? (
        <CircleAlert className="size-3.5 text-sun" aria-hidden="true" />
      ) : (
        <TrendingUp className="size-3.5 text-palm" aria-hidden="true" />
      )}
      {insight.forecast}
    </span>
  )
}

function CategoryRow({
  category,
  insight,
  money,
  onOpen,
}: {
  category: BudgetCategoryPlan
  insight: CategoryInsight
  money: BudgetMoney
  onOpen?: () => void
}) {
  const content = (
    <>
      <CategoryIcon category={category} />
      <span className="block min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-sea-ink">
            {category.name}
            {category.archived ? (
              <span className="ml-1.5 text-xs font-normal text-sea-ink-soft">
                (archived)
              </span>
            ) : null}
          </span>
          <CategoryStatusBadge insight={insight} />
        </span>
        <CategorySpend category={category} insight={insight} money={money} />
        <CategoryForecast insight={insight} className="hidden sm:flex" />
      </span>
    </>
  )

  if (!onOpen) {
    return <li className="flex items-start gap-3 px-1 py-3">{content}</li>
  }

  return (
    <li className="py-0.5">
      <Button
        type="button"
        variant="ghost"
        aria-label={`${category.name}: ${money(category.spent)} of ${money(category.planned)} spent, ${insight.statusLabel.toLowerCase()}. Show transactions`}
        className="h-auto w-full items-start justify-start gap-3 rounded-2xl px-1 py-2.5 text-left text-base font-normal whitespace-normal sm:px-2"
        onClick={onOpen}
      >
        {content}
      </Button>
    </li>
  )
}

/** A category's spending this cycle: the row's summary over its transactions. */
function CategoryTransactionsDialog({
  category,
  insight,
  cycle,
  money,
  onOpenChange,
  children,
}: {
  category: BudgetCategoryPlan
  insight: CategoryInsight
  cycle: BudgetCycle
  money: BudgetMoney
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent sheet className="sm:max-w-lg">
        <DialogHeader className="flex-row items-center gap-3">
          <CategoryIcon category={category} className="size-10" />
          <div className="min-w-0">
            <DialogTitle className="truncate">{category.name}</DialogTitle>
            <DialogDescription>
              {GROUP_META[category.group].label} · {cycle.label}
            </DialogDescription>
          </div>
        </DialogHeader>
        <div className={cn(TRAY, 'px-4 py-3.5')}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-sea-ink">
              Spent this cycle
            </span>
            <CategoryStatusBadge insight={insight} />
          </div>
          <CategorySpend category={category} insight={insight} money={money} />
          <CategoryForecast insight={insight} className="flex" />
        </div>
        <div className="@container -mx-2 min-w-0">{children}</div>
      </DialogContent>
    </Dialog>
  )
}

function CategoryPlanCard({
  cycle,
  money,
  onOpenCategory,
}: {
  cycle: BudgetCycle
  money: BudgetMoney
  onOpenCategory?: (categoryId: string) => void
}) {
  const expectedIncome = positiveAmount(cycle.expectedIncome)
  const grouped = GROUPS.map((group) => ({
    group,
    categories: cycle.categories.filter((category) => category.group === group),
  }))

  return (
    <Card variant="panel" className="min-w-0 gap-4 p-4 sm:p-5">
      <CardHeading
        title="Needs and wants"
        description={`${money(cycle.spendingLimit)} to spend on your plan`}
      />
      {grouped.map(({ group, categories }) => (
        <section
          key={group}
          aria-labelledby={`budget-group-${group}`}
          className={cn(TRAY, '-mx-1.5 px-2 pt-3 pb-1 sm:mx-0 sm:px-3')}
        >
          <div className="flex items-center justify-between gap-3 px-1">
            <h3
              id={`budget-group-${group}`}
              className="flex items-center gap-2 text-sm font-bold text-sea-ink-soft"
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: GROUP_META[group].color }}
                aria-hidden="true"
              />
              {GROUP_META[group].label}
            </h3>
            <span className="text-sm font-semibold text-sea-ink-soft tabular-nums">
              {money(groupTotal(cycle.categories, group))}
            </span>
          </div>
          {categories.length > 0 ? (
            <ul className="divide-y divide-(--line)">
              {categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  insight={getCategoryInsight(
                    category,
                    cycle,
                    expectedIncome,
                    money,
                  )}
                  money={money}
                  onOpen={
                    onOpenCategory
                      ? () => onOpenCategory(category.id)
                      : undefined
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="px-1 py-3 text-sm text-sea-ink-soft">
              No {GROUP_META[group].label.toLowerCase()} planned yet.
            </p>
          )}
        </section>
      ))}
    </Card>
  )
}

/** Linked income decides the status; a hand tick only fills the gap. */
function getIncomeSourceStatus(source: BudgetIncomeSourcePlan) {
  const planned = positiveAmount(source.expectedAmount)
  const landed = positiveAmount(source.landedAmount ?? source.actualAmount)
  const status = incomeSourceStatus(landed, planned)
  if (status === 'landed') return 'Arrived'
  if (source.markedArrived) return 'Marked arrived'
  if (status === 'partial') return 'Part arrived'
  return 'Waiting'
}

function IncomeSourcesCard({
  cycle,
  money,
  onManage,
  onAddOneOff,
  onEditOneOff,
  onSetArrived,
}: {
  cycle: BudgetCycle
  money: BudgetMoney
  onManage?: () => void
  onAddOneOff?: () => void
  onEditOneOff?: (source: BudgetIncomeSourcePlan) => void
  onSetArrived?: (source: BudgetIncomeSourcePlan, arrived: boolean) => void
}) {
  const sources = cycle.incomeSources ?? []
  const planned = positiveAmount(cycle.expectedIncome)
  const actual = sources.reduce(
    (total, source) => total + positiveAmount(source.actualAmount),
    0,
  )
  const totalActual = positiveAmount(cycle.actualIncome)
  const unassigned = Math.max(
    0,
    positiveAmount(cycle.unassignedIncome ?? totalActual - actual),
  )
  const actualTotal = Math.max(totalActual, actual + unassigned)
  const actualPercent =
    planned > 0 ? clampPercent((actualTotal / planned) * 100) : 0
  const investment = positiveAmount(cycle.investmentIncome)
  const unassignedNotice = (
    <>
      {unassigned > 0 ? (
        <div className="rounded-2xl bg-sun/12 px-3.5 py-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold text-sea-ink">
              Income without a source
            </span>
            <span className="font-bold text-sea-ink tabular-nums">
              {money(unassigned)}
            </span>
          </div>
          <p className="mt-1 text-[0.8rem] text-sea-ink-soft">
            Counted in income expected, but not linked to one of your paydays.
          </p>
        </div>
      ) : null}
      {investment > 0 ? (
        <div className={cn(TRAY, 'rounded-2xl px-3.5 py-3 text-sm')}>
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold text-sea-ink">
              Investment returns
            </span>
            <span className="font-bold text-sea-ink tabular-nums">
              {money(investment)}
            </span>
          </div>
          <p className="mt-1 text-[0.8rem] text-sea-ink-soft">
            Not counted in your budget income. Tracked on your investment
            accounts and net worth.
          </p>
        </div>
      ) : null}
    </>
  )
  const addOneOffButton =
    onAddOneOff && !cycle.isClosed ? (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="ml-1 self-start max-sm:h-10"
        onClick={onAddOneOff}
      >
        <Plus aria-hidden="true" />
        Add one-off income
      </Button>
    ) : null

  return (
    <Card
      variant="panel"
      glass={sources.length <= 3 /* Glass must stay short. */}
      className="min-w-0 gap-4 p-4 sm:p-5"
    >
      <CardHeading
        title="Money coming in"
        description="Each payday you expect, and what has arrived."
        action={
          onManage ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0 max-sm:h-10"
              onClick={onManage}
            >
              Manage
            </Button>
          ) : null
        }
      />
      {sources.length > 0 ? (
        <>
          <div className={cn(TRAY, 'p-4')}>
            <div className="flex items-center justify-between gap-3 text-sm text-sea-ink-soft tabular-nums">
              <span>
                <span className="font-bold text-sea-ink">
                  {money(actualTotal)}
                </span>{' '}
                arrived
              </span>
              <span>{money(planned)} expected</span>
            </div>
            <Progress
              value={actualPercent}
              aria-label="Income arrived against plan"
              aria-valuetext={`${formatBudgetPercent(actualPercent)} of expected income arrived`}
              className={cn('mt-2.5 h-3', TUBE, LAGOON_PROGRESS)}
            />
          </div>
          <ul className="-mt-1 divide-y divide-(--line)">
            {sources.map((source) => {
              const Icon = source.icon ?? Banknote
              const sourcePlan = positiveAmount(source.expectedAmount)
              const sourceActual = positiveAmount(source.actualAmount)
              const sourceProgress =
                sourcePlan > 0
                  ? clampPercent((sourceActual / sourcePlan) * 100)
                  : 0
              const status = getIncomeSourceStatus(source)
              const marked = status === 'Marked arrived'
              const canTick =
                onSetArrived !== undefined &&
                !cycle.isClosed &&
                status !== 'Arrived'
              const statusContent = (
                <>
                  {status === 'Arrived' || marked ? (
                    <Check aria-hidden="true" />
                  ) : canTick ? (
                    <Circle aria-hidden="true" />
                  ) : null}
                  {status}
                </>
              )
              return (
                <li
                  key={source.id}
                  className="flex items-start gap-3 px-1 py-3"
                >
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-xl bg-palm/12 text-palm shadow-[inset_0_1px_0_var(--inset-glint)]"
                    aria-hidden="true"
                  >
                    <Icon className="size-[1.125rem]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-1 font-semibold text-sea-ink">
                        <span className="truncate">{source.name}</span>
                        {source.oneOff && onEditOneOff && !cycle.isClosed ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="-my-1 shrink-0 text-sea-ink-soft"
                            aria-label={`Edit ${source.name}`}
                            onClick={() => onEditOneOff(source)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                        ) : null}
                      </p>
                      <Badge
                        variant={
                          status === 'Arrived' || marked
                            ? 'success'
                            : status === 'Part arrived'
                              ? 'default'
                              : 'secondary'
                        }
                        className={cn(
                          'shrink-0',
                          canTick &&
                            'relative cursor-pointer after:absolute after:-inset-2.5 hover:border-palm/30 hover:text-palm',
                        )}
                        asChild={canTick}
                      >
                        {canTick ? (
                          <button
                            type="button"
                            aria-pressed={marked}
                            aria-label={
                              marked
                                ? `${source.name} marked arrived. Tap to undo`
                                : `Mark ${source.name} as arrived`
                            }
                            title={
                              marked
                                ? 'Ticked off by you. Tap to undo'
                                : 'Tap to mark as arrived'
                            }
                            onClick={() => onSetArrived(source, !marked)}
                          >
                            {statusContent}
                          </button>
                        ) : (
                          statusContent
                        )}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[0.8rem] text-sea-ink-soft tabular-nums sm:text-sm">
                      {money(sourceActual)} of {money(sourcePlan)}
                      {marked ? ' · ticked off, no income logged' : null}
                    </p>
                    <Progress
                      value={sourceProgress}
                      aria-label={`${source.name} arrived against plan`}
                      aria-valuetext={`${money(sourceActual)} of ${money(sourcePlan)} arrived`}
                      className={cn('mt-2 h-2', TUBE, LAGOON_PROGRESS)}
                    />
                    {source.note ? (
                      <p className="mt-1.5 text-[0.8rem] text-sea-ink-soft">
                        {source.note}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
          {unassignedNotice}
          {addOneOffButton}
        </>
      ) : (
        <>
          {unassignedNotice}
          <p className={cn(TRAY, 'px-4 py-5 text-sm text-sea-ink-soft')}>
            No income sources have been added to this cycle yet.
          </p>
          {addOneOffButton}
        </>
      )}
    </Card>
  )
}

function HistoryCard({
  rows,
  money,
}: {
  rows: readonly BudgetHistoryRow[]
  money: BudgetMoney
}) {
  return (
    <Card variant="panel" className="min-w-0 gap-4 p-4 sm:p-5">
      <CardHeading
        title="Past cycles"
        description="What happened in each finished payday cycle."
      />
      {rows.length > 0 ? (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <table className="w-full min-w-[720px] border-separate border-spacing-y-1.5 text-left">
            <caption className="sr-only">
              Budget results for each payday cycle
            </caption>
            <thead>
              <tr className="text-[0.8rem] font-semibold text-sea-ink-soft">
                <th className="px-3 py-1.5 font-semibold">Cycle</th>
                <th className="px-3 py-1.5 text-right font-semibold">Income</th>
                <th className="px-3 py-1.5 text-right font-semibold">Needs</th>
                <th className="px-3 py-1.5 text-right font-semibold">Wants</th>
                <th className="px-3 py-1.5 text-right font-semibold">
                  Savings
                </th>
                <th className="px-3 py-1.5 text-right font-semibold">Spent</th>
                <th className="px-3 py-1.5 text-right font-semibold">
                  Left over
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className="bg-lagoon-deep/6 text-sm text-sea-ink"
                >
                  <th
                    scope="row"
                    className="rounded-l-2xl px-3 py-3 text-left font-bold"
                  >
                    <span className="block">{row.label}</span>
                    {row.rangeLabel ? (
                      <span className="mt-0.5 block text-[0.8rem] font-normal text-sea-ink-soft">
                        {row.rangeLabel}
                      </span>
                    ) : null}
                  </th>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {money(row.income)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {money(row.needs)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {money(row.wants)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {money(row.savings)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {money(row.spent)}
                  </td>
                  <td
                    className={cn(
                      'rounded-r-2xl px-3 py-3 text-right font-bold tabular-nums',
                      row.surplus < 0 ? OVER_TEXT : 'text-palm',
                    )}
                  >
                    <span className="inline-flex items-center justify-end gap-1">
                      {row.surplus < 0 ? (
                        <ArrowDownRight
                          className="size-3.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      )}
                      {money(Math.abs(row.surplus))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p
          className={cn(
            TRAY,
            'px-4 py-8 text-center text-sm text-sea-ink-soft',
          )}
        >
          Finish a payday cycle to start building your history.
        </p>
      )}
    </Card>
  )
}

function BudgetEditDialog({
  cycle,
  currency,
  showCurrencyNote = false,
  open,
  draft,
  focusSavingsOnOpen = false,
  onOpenChange,
  onDraftChange,
  onManageIncomeSources,
  onSave,
}: {
  cycle: BudgetCycle
  currency: string
  showCurrencyNote?: boolean
  open: boolean
  draft: BudgetDraft | undefined
  focusSavingsOnOpen?: boolean
  onOpenChange: (open: boolean) => void
  onDraftChange: (draft: BudgetDraft) => void
  onManageIncomeSources?: () => void
  onSave: (update: BudgetPlanUpdate) => void | Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const savingsInputRef = useRef<HTMLInputElement>(null)
  const categories = editableCategories(cycle)
  const savingsPlan = cycleSavingsTarget(cycle)

  if (!draft) return null

  const draftSavingsAmount = parseStrictAmount(draft.savingsTarget)

  const handleAmountChange =
    (field: 'spendingLimit') => (event: ChangeEvent<HTMLInputElement>) => {
      setSaveError(null)
      onDraftChange({ ...draft, [field]: event.target.value })
    }

  const handleSavingsModeChange = (value: string) => {
    if (value !== 'rates' && value !== 'custom') return
    setSaveError(null)
    onDraftChange({
      ...draft,
      savingsTargetMode: value,
      savingsTarget:
        value === 'custom' && draft.savingsTarget.trim() === ''
          ? String(Math.max(0, Math.round(savingsPlan.defaultTarget)))
          : draft.savingsTarget,
    })
  }

  const handleSavingsTargetChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSaveError(null)
    onDraftChange({ ...draft, savingsTarget: event.target.value })
  }

  const handleCategoryChange =
    (id: string) => (event: ChangeEvent<HTMLInputElement>) => {
      setSaveError(null)
      onDraftChange({
        ...draft,
        categoryPlans: { ...draft.categoryPlans, [id]: event.target.value },
      })
    }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const spendingLimit = parseAmount(draft.spendingLimit)
    let savingsTarget: number | null = null
    if (draft.savingsTargetMode === 'custom') {
      const customTarget = parseStrictAmount(draft.savingsTarget)
      if (customTarget === null) {
        setSaveError('Enter a savings target of 0 or more.')
        return
      }
      savingsTarget = customTarget
    }
    const categoryPlans = categories.map((category) => ({
      categoryId: category.id,
      plannedAmount: parseAmount(draft.categoryPlans[category.id] ?? ''),
    }))
    const categoryTotal = categoryPlans.reduce(
      (sum, plan) => sum + plan.plannedAmount,
      0,
    )
    if (categoryTotal > spendingLimit) {
      setSaveError(
        `Category plans exceed the spending limit by ${formatBudgetMoney(categoryTotal - spendingLimit, currency)}.`,
      )
      return
    }

    const update = {
      cycleId: cycle.id,
      spendingLimit,
      savingsTarget,
      categoryPlans,
    } satisfies BudgetPlanUpdate

    setSaveError(null)
    setSaving(true)
    try {
      await onSave(update)
    } catch (error) {
      setSaveError(
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Unable to save this cycle plan.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (saving) return
    setSaveError(null)
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        sheet
        className="max-h-[min(90vh,760px)]"
        // Keeps the pinned header under the close button.
        bodyClassName="isolate scroll-py-24"
        onOpenAutoFocus={(event) => {
          if (!focusSavingsOnOpen || !savingsInputRef.current) return
          if (window.matchMedia('(pointer: coarse)').matches) return
          event.preventDefault()
          savingsInputRef.current.focus()
          savingsInputRef.current.select()
        }}
      >
        <DialogHeader className="sticky -top-(--dialog-p) z-10 -mx-(--dialog-p) -mt-(--dialog-p) border-b border-(--line) bg-(--pane-solid)/90 pt-4 pr-16 pb-3 pl-(--dialog-p) backdrop-blur-xl">
          <p className="field-label">{cycle.label}</p>
          <DialogTitle>Edit cycle plan</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Adjust your limit, savings target, and category amounts. Each new
          cycle starts with what you spent in the previous one.
          {showCurrencyNote ? ' Plans are edited and saved in kwacha (K).' : ''}
        </DialogDescription>
        <form className="space-y-6" onSubmit={handleSubmit}>
          <section className="space-y-3" aria-labelledby="budget-plan-totals">
            <div>
              <h3
                id="budget-plan-totals"
                className="text-sm font-extrabold text-sea-ink"
              >
                Cycle totals
              </h3>
              <p className="mt-1 text-xs text-sea-ink-soft">
                Keep savings separate from the spending limit.
              </p>
            </div>
            <div className="space-y-3">
              <Label
                htmlFor="budget-spending-limit"
                className="flex flex-col items-stretch gap-1.5 font-normal normal-case tracking-normal select-text"
              >
                <span className="text-xs font-bold text-sea-ink-soft">
                  Spending limit ({currency})
                </span>
                <Input
                  id="budget-spending-limit"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={draft.spendingLimit}
                  onChange={handleAmountChange('spendingLimit')}
                />
                {hasPreviousCycle(cycle) ? (
                  <span className="text-xs text-sea-ink-soft">
                    Last cycle spent{' '}
                    {formatBudgetMoney(
                      positiveAmount(cycle.previousActualSpending),
                      currency,
                    )}
                  </span>
                ) : null}
              </Label>
              <div className={cn(TRAY, 'space-y-3 rounded-2xl p-3.5')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sea-ink-soft">
                    Savings target
                  </span>
                  <ToggleGroup
                    type="single"
                    size="sm"
                    value={draft.savingsTargetMode}
                    aria-label="Savings target mode"
                    onValueChange={handleSavingsModeChange}
                  >
                    <ToggleGroupItem value="rates">From rates</ToggleGroupItem>
                    <ToggleGroupItem value="custom">Custom</ToggleGroupItem>
                  </ToggleGroup>
                </div>
                {draft.savingsTargetMode === 'custom' ? (
                  <Label
                    htmlFor="budget-savings-target"
                    className="flex flex-col items-stretch gap-1.5 font-normal normal-case tracking-normal select-text"
                  >
                    <span className="sr-only">
                      Custom savings target ({currency})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-sea-ink-soft">
                        {currency}
                      </span>
                      <Input
                        ref={savingsInputRef}
                        id="budget-savings-target"
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={draft.savingsTarget}
                        onChange={handleSavingsTargetChange}
                        aria-invalid={
                          draftSavingsAmount === null ? true : undefined
                        }
                        aria-describedby="budget-savings-target-hint"
                      />
                    </div>
                    <span
                      id="budget-savings-target-hint"
                      className="text-xs text-sea-ink-soft"
                    >
                      {savingsPlan.defaultTarget > 0
                        ? `Your income rates default to ${formatBudgetMoney(savingsPlan.defaultTarget, currency)}.`
                        : 'Set a custom savings goal for this cycle.'}
                      {cycle.expectedIncome > 0 && draftSavingsAmount !== null
                        ? ` ${formatBudgetPercent((draftSavingsAmount / cycle.expectedIncome) * 100)} of expected income.`
                        : ''}
                    </span>
                  </Label>
                ) : (
                  <div>
                    <p className="text-lg font-bold text-palm tabular-nums">
                      {formatBudgetMoney(savingsPlan.defaultTarget, currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-sea-ink-soft">
                      Based on the savings rate for each income source
                      {cycle.expectedIncome > 0
                        ? ` (${formatBudgetPercent((savingsPlan.defaultTarget / cycle.expectedIncome) * 100)} of expected income)`
                        : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section
            className="space-y-3"
            aria-labelledby="budget-plan-categories"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3
                  id="budget-plan-categories"
                  className="text-sm font-extrabold text-sea-ink"
                >
                  Category plans
                </h3>
                <p className="mt-1 text-xs text-sea-ink-soft">
                  These amounts make up your spending limit.
                </p>
              </div>
              {canApplyPreviousSpend(cycle) ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="max-sm:h-10"
                  onClick={() =>
                    onDraftChange(applyPreviousSpend(cycle, draft))
                  }
                >
                  Use last cycle&apos;s spend
                </Button>
              ) : null}
            </div>
            <div className={cn(TRAY, 'divide-y divide-(--line) px-4')}>
              {categories.length > 0 ? (
                categories.map((category) => (
                  <Label
                    key={category.id}
                    htmlFor={`budget-category-${category.id}`}
                    className="flex items-center gap-3 py-3 font-normal normal-case tracking-normal select-text"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-sea-ink">
                        {category.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-sea-ink-soft">
                        {GROUP_META[category.group].label}
                        {hasPreviousCycle(cycle)
                          ? ` · last cycle ${formatBudgetMoney(positiveAmount(category.previousSpent), currency)}`
                          : ''}
                      </span>
                    </span>
                    <span className="flex w-32 items-center gap-2">
                      <span className="text-xs font-semibold text-sea-ink-soft">
                        {currency}
                      </span>
                      <Input
                        id={`budget-category-${category.id}`}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={draft.categoryPlans[category.id] ?? ''}
                        onChange={handleCategoryChange(category.id)}
                        aria-label={`${category.name} planned amount`}
                        className="h-10"
                      />
                    </span>
                  </Label>
                ))
              ) : (
                <p className="py-4 text-sm text-sea-ink-soft">
                  Add categories to shape this cycle.
                </p>
              )}
            </div>
          </section>

          <section className="space-y-3" aria-labelledby="budget-plan-income">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3
                  id="budget-plan-income"
                  className="text-sm font-extrabold text-sea-ink"
                >
                  Income plans
                </h3>
                <p className="mt-1 text-xs text-sea-ink-soft">
                  Regular paydays are managed with your income sources. One-offs
                  are edited under Money coming in.
                </p>
              </div>
              {onManageIncomeSources ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="max-sm:h-10"
                  onClick={() => {
                    handleOpenChange(false)
                    onManageIncomeSources()
                  }}
                >
                  Manage income sources
                </Button>
              ) : null}
            </div>
            <div className={cn(TRAY, 'divide-y divide-(--line) px-4')}>
              {(cycle.incomeSources ?? []).length > 0 ? (
                (cycle.incomeSources ?? []).map((source) => (
                  <div key={source.id} className="flex items-center gap-3 py-3">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-xl bg-palm/10 text-palm"
                      aria-hidden="true"
                    >
                      <Banknote className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-sea-ink">
                        {source.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-sea-ink-soft">
                        {formatBudgetMoney(
                          positiveAmount(source.expectedAmount),
                          currency,
                        )}
                        {source.expectedAmountMax === undefined
                          ? ''
                          : `–${formatBudgetMoney(positiveAmount(source.expectedAmountMax), currency)}`}
                        {' · '}
                        {Math.round(Math.max(0, source.savingsRate) * 100)}%
                        saved
                      </span>
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-4 text-sm text-sea-ink-soft">
                  Add an income source to plan paydays independently.
                </p>
              )}
            </div>
          </section>

          {saveError && (
            <p
              role="alert"
              className="rounded-xl border border-coral/25 bg-coral/8 px-3.5 py-3 text-sm font-semibold text-coral-deep"
            >
              {saveError}
            </p>
          )}

          {/* Clipped, or the save button's glass adds scroll past the footer. */}
          <DialogFooter sticky className="flex-row justify-end gap-3">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <Check aria-hidden="true" />
              {saving ? 'Saving…' : 'Save cycle plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PageTitle() {
  return (
    <h1 className="font-display mt-1 text-[1.75rem] font-bold tracking-tight text-sea-ink sm:text-4xl">
      Budget
    </h1>
  )
}

function EmptyBudgetState() {
  return (
    <>
      <header>
        <p className="text-sm text-sea-ink-soft">Plan your paydays</p>
        <PageTitle />
      </header>
      <Card
        variant="panel"
        glass
        className="mt-5 max-w-xl items-center gap-4 p-8 text-center sm:mt-6 sm:p-10"
      >
        <span
          className="grid size-14 place-items-center rounded-2xl bg-lagoon-deep/12 text-lagoon-deep"
          aria-hidden="true"
        >
          <WalletCards className="size-7" />
        </span>
        <div>
          <h2 className="text-lg font-bold text-sea-ink">
            Your budget starts with a cycle
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-sea-ink-soft">
            Create a payday cycle to plan income, savings, and spending in one
            place.
          </p>
        </div>
      </Card>
    </>
  )
}

export function BudgetPage({
  cycles,
  history = [],
  currentCycleId,
  currency = 'K',
  formatMoney,
  defaultTab = 'current',
  className,
  onCycleChange,
  onTabChange,
  onManageIncomeSources,
  onSavePlan,
  onSaveOneOffIncome,
  onRemoveOneOffIncome,
  onSetIncomeArrived,
  renderSpendChart,
  renderCategoryTransactions,
}: BudgetPageProps) {
  const money: BudgetMoney =
    formatMoney ?? ((value) => formatBudgetMoney(value, currency))
  const selectedCycle =
    cycles.find((cycle) => cycle.id === currentCycleId) ?? cycles.at(0)
  const [activeTab, setActiveTab] = useState<BudgetTab>(defaultTab)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [focusSavingsInput, setFocusSavingsInput] = useState(false)
  const [draft, setDraft] = useState<BudgetDraft | undefined>()
  const [oneOffDialog, setOneOffDialog] = useState<{
    open: boolean
    income?: BudgetIncomeSourcePlan
  }>({ open: false })
  const [openCategoryId, setOpenCategoryId] = useState<string>()

  if (!selectedCycle) {
    return (
      <div className={cn('w-full', className)}>
        <EmptyBudgetState />
      </div>
    )
  }

  const expectedIncome = positiveAmount(selectedCycle.expectedIncome)
  const actualIncome = positiveAmount(selectedCycle.actualIncome)
  const editingOneOff = oneOffDialog.income
  const openCategory = selectedCycle.categories.find(
    (category) => category.id === openCategoryId,
  )
  const savingsPlan = cycleSavingsTarget(selectedCycle)
  const plannedSavings = savingsPlan.target
  const actualSavings = Number.isFinite(selectedCycle.actualSavings)
    ? (selectedCycle.actualSavings ?? 0)
    : 0
  const spendingLimit = positiveAmount(selectedCycle.spendingLimit)
  const { unallocated } = computeBudgetAllocation({
    expectedIncome,
    spendingLimit,
    needsPlanned: groupTotal(selectedCycle.categories, 'needs'),
    wantsPlanned: groupTotal(selectedCycle.categories, 'wants'),
    plannedSavings,
  })
  const totalSpent =
    selectedCycle.actualSpending ??
    selectedCycle.categories.reduce(
      (total, category) => total + positiveAmount(category.spent),
      0,
    )

  const openEdit = () => {
    if (selectedCycle.isClosed) return
    setDraft(createDraft(selectedCycle))
    setFocusSavingsInput(false)
    setDialogOpen(true)
  }

  const openSavingsEdit = () => {
    if (selectedCycle.isClosed) return
    setDraft(createDraft(selectedCycle, { savingsMode: 'custom' }))
    setFocusSavingsInput(true)
    setDialogOpen(true)
  }

  const handleTabChange = (value: string) => {
    if (value !== 'current' && value !== 'trends' && value !== 'history') {
      return
    }
    const nextTab = value
    setActiveTab(nextTab)
    onTabChange?.(nextTab)
  }

  const handleSavePlan = async (update: BudgetPlanUpdate) => {
    await onSavePlan?.(update)
    setDialogOpen(false)
    setFocusSavingsInput(false)
  }

  return (
    <div className={cn('w-full', className)}>
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm text-sea-ink-soft">
            {selectedCycle.rangeLabel ?? selectedCycle.label}
          </p>
          <PageTitle />
        </div>
        <div className="flex w-full items-center gap-2.5 sm:w-auto">
          <CurrencyToggle />
          <Select value={selectedCycle.id} onValueChange={onCycleChange}>
            <SelectTrigger
              data-glass-host=""
              className="min-w-0 flex-1 rounded-full font-semibold max-sm:gap-1.5 sm:px-4 *:data-[slot=select-value]:flex-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lagoon focus-visible:outline-solid sm:w-[190px] sm:flex-none"
              aria-label="Choose budget cycle"
            >
              {/* The glass must be the trigger's first child. */}
              <GlassLayer blur={2} optics={PICKER_GLASS} />
              <CalendarDays className="size-4" aria-hidden="true" />
              <SelectValue placeholder="Choose cycle" />
            </SelectTrigger>
            <SelectContent position="popper">
              {cycles.map((cycle) => (
                <SelectItem key={cycle.id} value={cycle.id}>
                  {cycle.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant={selectedCycle.isClosed ? 'secondary' : 'default'}
            disabled={selectedCycle.isClosed}
            onClick={openEdit}
          >
            <Pencil aria-hidden="true" />
            {selectedCycle.isClosed ? 'Cycle ended' : 'Edit plan'}
          </Button>
        </div>
      </header>

      <GlassTile className="@container mt-5 gap-4 p-4 sm:mt-6 sm:gap-5 sm:p-6 lg:p-7">
        <BudgetHero
          cycle={selectedCycle}
          totalSpent={totalSpent}
          money={money}
        />
        <div className="grid divide-y divide-(--line) border-t border-(--line) @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-y-0 @2xl:pt-5">
          <StatTile
            label="Income expected"
            value={money(expectedIncome)}
            detail={
              actualIncome > 0
                ? `${money(actualIncome)} arrived so far`
                : 'Nothing arrived yet'
            }
          />
          <StatTile
            label="To save"
            badge={
              savingsPlan.isCustom ? (
                <Badge variant="secondary">Custom</Badge>
              ) : undefined
            }
            value={money(plannedSavings)}
            detail={
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span>
                  {actualSavings > 0
                    ? `${money(actualSavings)} saved so far`
                    : actualSavings < 0
                      ? `${money(Math.abs(actualSavings))} taken from savings`
                      : savingsPlan.isCustom
                        ? 'Custom goal this cycle'
                        : 'From your income rates'}
                </span>
                {!selectedCycle.isClosed && onSavePlan ? (
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-0 py-0 text-[0.8rem] font-bold sm:text-sm"
                    onClick={openSavingsEdit}
                  >
                    {savingsPlan.isCustom ? 'Edit target' : 'Set target'}
                  </Button>
                ) : null}
              </span>
            }
          />
          <StatTile
            label={unallocated < 0 ? 'Planned too much' : 'Not planned yet'}
            value={money(Math.abs(unallocated))}
            warn={unallocated < 0}
            detail={
              unallocated < 0
                ? 'Lower a plan so it fits your income'
                : 'Give it a job, or keep it spare'
            }
          />
        </div>
      </GlassTile>

      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="mt-5 gap-4 sm:mt-6 sm:gap-6"
      >
        <TabsList aria-label="Budget views" className="h-11 max-sm:w-full">
          <TabsTrigger value="current" className="px-2 sm:px-4">
            This cycle
          </TabsTrigger>
          <TabsTrigger value="trends" className="px-2 sm:px-4">
            Trends
          </TabsTrigger>
          <TabsTrigger value="history" className="px-2 sm:px-4">
            Past cycles
          </TabsTrigger>
        </TabsList>

        {/* The category list takes the wide column; the income map and
            sources stack on the right from `xl`. */}
        <TabsContent
          value="current"
          className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:items-start"
        >
          <CategoryPlanCard
            cycle={selectedCycle}
            money={money}
            onOpenCategory={
              renderCategoryTransactions ? setOpenCategoryId : undefined
            }
          />
          <div className="grid gap-4 sm:gap-6">
            <AllocationCard
              cycle={selectedCycle}
              money={money}
              onShowTrends={() => handleTabChange('trends')}
            />
            <IncomeSourcesCard
              cycle={selectedCycle}
              money={money}
              onManage={onManageIncomeSources}
              onAddOneOff={
                onSaveOneOffIncome
                  ? () => setOneOffDialog({ open: true })
                  : undefined
              }
              onEditOneOff={
                onSaveOneOffIncome
                  ? (income) => setOneOffDialog({ open: true, income })
                  : undefined
              }
              onSetArrived={
                onSetIncomeArrived
                  ? (income, arrived) =>
                      onSetIncomeArrived(selectedCycle.id, income.id, arrived)
                  : undefined
              }
            />
          </div>
        </TabsContent>
        <TabsContent value="trends">
          <BudgetTrends
            cycle={selectedCycle}
            money={money}
            spendChart={renderSpendChart?.(selectedCycle)}
          />
        </TabsContent>
        <TabsContent value="history">
          <HistoryCard rows={history} money={money} />
        </TabsContent>
      </Tabs>

      <BudgetEditDialog
        key={selectedCycle.id}
        cycle={selectedCycle}
        currency={currency}
        showCurrencyNote={Boolean(formatMoney)}
        open={dialogOpen}
        draft={draft}
        focusSavingsOnOpen={focusSavingsInput}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen)
          if (!nextOpen) setFocusSavingsInput(false)
        }}
        onDraftChange={setDraft}
        onManageIncomeSources={onManageIncomeSources}
        onSave={handleSavePlan}
      />
      {renderCategoryTransactions && openCategory ? (
        <CategoryTransactionsDialog
          category={openCategory}
          insight={getCategoryInsight(
            openCategory,
            selectedCycle,
            expectedIncome,
            money,
          )}
          cycle={selectedCycle}
          money={money}
          onOpenChange={(open) => {
            if (!open) setOpenCategoryId(undefined)
          }}
        >
          {renderCategoryTransactions({
            cycleId: selectedCycle.id,
            categoryId: openCategory.id,
            close: () => setOpenCategoryId(undefined),
          })}
        </CategoryTransactionsDialog>
      ) : null}
      {onSaveOneOffIncome && oneOffDialog.open ? (
        <OneOffIncomeDialog
          open
          income={editingOneOff}
          cycleLabel={selectedCycle.label}
          currency={currency}
          onOpenChange={(open) => {
            if (!open) setOneOffDialog({ open: false })
          }}
          onSave={(input) =>
            onSaveOneOffIncome({
              ...input,
              cycleId: selectedCycle.id,
              id: editingOneOff?.id,
            })
          }
          onRemove={
            editingOneOff && onRemoveOneOffIncome
              ? () => onRemoveOneOffIncome(editingOneOff.id)
              : undefined
          }
        />
      ) : null}
    </div>
  )
}
