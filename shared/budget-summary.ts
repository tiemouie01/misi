import { spendableExpectedIncome } from './income.ts'
import { wholePercents } from './spending-split.ts'

export type AllocationSegmentKey =
  | 'needs'
  | 'wants'
  | 'otherSpending'
  | 'savings'
  | 'investments'
  | 'unallocated'

export interface AllocationSegment {
  key: AllocationSegmentKey
  amount: number
  /** Whole-number percent (sums to 100 when not over-planned). */
  percent: number
}

export interface BudgetAllocationSummary {
  expectedIncome: number
  spendableIncome: number
  investmentIncome: number
  unassignedSpending: number
  /** Spendable expected income minus planned savings and spending limit. */
  unallocated: number
  segments: AllocationSegment[]
}

function nonNegative(value: number | undefined) {
  return Number.isFinite(value) ? Math.max(0, value ?? 0) : 0
}

/**
 * Splits a cycle's expected income across planned needs, wants, any unassigned
 * part of the spending limit, planned savings, non-spendable investment
 * returns, and what is still free (or over-planned).
 *
 * Uses `spendingLimit` (not only `needs + wants`) and excludes non-spendable
 * investment returns from `unallocated` so the hero summary and the income
 * breakdown always agree.
 */
export function computeBudgetAllocation(input: {
  expectedIncome: number
  investmentIncome?: number
  spendingLimit: number
  needsPlanned: number
  wantsPlanned: number
  plannedSavings: number
}): BudgetAllocationSummary {
  const expectedIncome = nonNegative(input.expectedIncome)
  const investmentIncome = Math.min(
    expectedIncome,
    nonNegative(input.investmentIncome),
  )
  const spendableIncome = spendableExpectedIncome(
    expectedIncome,
    investmentIncome,
  )
  const needs = nonNegative(input.needsPlanned)
  const wants = nonNegative(input.wantsPlanned)
  const savings = nonNegative(input.plannedSavings)
  const spendingLimit = Math.max(
    nonNegative(input.spendingLimit),
    needs + wants,
  )
  const unassignedSpending = Math.max(0, spendingLimit - needs - wants)
  const unallocated = spendableIncome - savings - spendingLimit

  const rawSegments: Array<{ key: AllocationSegmentKey; amount: number }> = [
    { key: 'needs', amount: needs },
    { key: 'wants', amount: wants },
    ...(unassignedSpending > 0
      ? [{ key: 'otherSpending' as const, amount: unassignedSpending }]
      : []),
    { key: 'savings', amount: savings },
    ...(investmentIncome > 0
      ? [{ key: 'investments' as const, amount: investmentIncome }]
      : []),
    { key: 'unallocated', amount: Math.abs(unallocated) },
  ]

  let percents: number[]
  if (expectedIncome <= 0) {
    percents = rawSegments.map(() => 0)
  } else if (unallocated >= 0) {
    percents = wholePercents(
      rawSegments.map((segment) => segment.amount),
      expectedIncome,
    )
  } else {
    percents = rawSegments.map((segment) =>
      Math.round((segment.amount / expectedIncome) * 100),
    )
  }

  return {
    expectedIncome,
    spendableIncome,
    investmentIncome,
    unassignedSpending,
    unallocated,
    segments: rawSegments.map((segment, index) => ({
      ...segment,
      percent: percents[index],
    })),
  }
}

export type CategoryBudgetStatus =
  'on-track' | 'watch' | 'over-budget' | 'not-started'

export type CategoryForecastKind =
  | 'over-unplanned'
  | 'no-plan'
  | 'over-planned'
  | 'closed-empty'
  | 'closed-exact'
  | 'closed-left'
  | 'used-up'
  | 'watch-days'
  | 'watch-fast'
  | 'open-empty'
  | 'on-pace-left'
  | 'on-track'

export interface CategoryBudgetEvaluation {
  remaining: number
  spentPercent: number
  status: CategoryBudgetStatus
  projected: number | null
  daysUntilLimit: number
  forecastKind: CategoryForecastKind
}

export function evaluateCategoryBudget(input: {
  planned: number
  spent: number
  daysElapsed?: number
  totalDays?: number
  isClosed?: boolean
}): CategoryBudgetEvaluation {
  const planned = nonNegative(input.planned)
  const spent = nonNegative(input.spent)
  const remaining = planned - spent
  const spentPercent =
    planned > 0 ? (spent / planned) * 100 : spent > 0 ? 100 : 0
  const elapsed = nonNegative(input.daysElapsed)
  const totalDays = nonNegative(input.totalDays)
  const hasPace = elapsed > 0 && totalDays > 0
  const projected = hasPace ? (spent / elapsed) * totalDays : null

  if (planned === 0 && spent > 0) {
    return {
      remaining,
      spentPercent,
      status: 'over-budget',
      projected,
      daysUntilLimit: 0,
      forecastKind: 'over-unplanned',
    }
  }

  if (planned === 0) {
    return {
      remaining,
      spentPercent,
      status: 'not-started',
      projected,
      daysUntilLimit: 0,
      forecastKind: 'no-plan',
    }
  }

  if (spent > planned) {
    return {
      remaining,
      spentPercent,
      status: 'over-budget',
      projected,
      daysUntilLimit: 0,
      forecastKind: 'over-planned',
    }
  }

  if (input.isClosed) {
    if (spent === 0) {
      return {
        remaining,
        spentPercent,
        status: 'not-started',
        projected,
        daysUntilLimit: 0,
        forecastKind: 'closed-empty',
      }
    }
    return {
      remaining,
      spentPercent,
      status: 'on-track',
      projected,
      daysUntilLimit: 0,
      forecastKind: remaining === 0 ? 'closed-exact' : 'closed-left',
    }
  }

  if (remaining === 0) {
    return {
      remaining,
      spentPercent,
      status: 'watch',
      projected,
      daysUntilLimit: 0,
      forecastKind: 'used-up',
    }
  }

  const isWatch =
    spentPercent >= 85 || (projected !== null && projected > planned * 1.1)

  if (isWatch) {
    const dailySpend = elapsed > 0 ? spent / elapsed : 0
    const daysUntilLimit =
      dailySpend > 0 && remaining > 0 ? Math.ceil(remaining / dailySpend) : 0

    return {
      remaining,
      spentPercent,
      status: 'watch',
      projected,
      daysUntilLimit,
      forecastKind: daysUntilLimit > 0 ? 'watch-days' : 'watch-fast',
    }
  }

  if (spent === 0) {
    return {
      remaining,
      spentPercent,
      status: 'not-started',
      projected,
      daysUntilLimit: 0,
      forecastKind: 'open-empty',
    }
  }

  const projectedRemainder = projected !== null ? planned - projected : null
  return {
    remaining,
    spentPercent,
    status: 'on-track',
    projected,
    daysUntilLimit: 0,
    forecastKind:
      projectedRemainder !== null && projectedRemainder > 0
        ? 'on-pace-left'
        : 'on-track',
  }
}
