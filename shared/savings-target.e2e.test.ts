import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  computeBudgetAllocation,
  resolveRolloverSavingsTarget,
  resolveSavingsTarget,
} from './budget-summary.ts'
import { splitOf } from './spending-split.ts'

interface CyclePlanState {
  spendingLimit: number
  needsPlanned: number
  wantsPlanned: number
  expectedIncome: number
  actualSavings: number
  customSavingsTarget?: number
  incomePlans: Array<{ expectedAmount: number; savingsRate: number }>
}

function summarizeCycle(cycle: CyclePlanState) {
  const savings = resolveSavingsTarget({
    customSavingsTarget: cycle.customSavingsTarget,
    incomePlans: cycle.incomePlans,
  })
  const allocation = computeBudgetAllocation({
    expectedIncome: cycle.expectedIncome,
    spendingLimit: cycle.spendingLimit,
    needsPlanned: cycle.needsPlanned,
    wantsPlanned: cycle.wantsPlanned,
    plannedSavings: savings.target,
  })
  const split = splitOf({
    needs: cycle.needsPlanned,
    wants: cycle.wantsPlanned,
    savings: savings.target,
    ...(allocation.unassignedSpending > 0
      ? { other: allocation.unassignedSpending }
      : {}),
  })
  return {
    savings,
    savingsVariance: cycle.actualSavings - savings.target,
    allocation,
    split,
  }
}

function applySavedSavingsTarget(
  cycle: CyclePlanState,
  savingsTarget: number | null | undefined,
): CyclePlanState {
  if (savingsTarget === null) {
    const { customSavingsTarget: _cleared, ...rest } = cycle
    return rest
  }
  if (savingsTarget !== undefined) {
    return { ...cycle, customSavingsTarget: savingsTarget }
  }
  return cycle
}

test('e2e: default percentage target -> custom target -> zero target -> reset to percentages', () => {
  let cycle: CyclePlanState = {
    expectedIncome: 2_300_000,
    spendingLimit: 650_000,
    needsPlanned: 400_000,
    wantsPlanned: 250_000,
    actualSavings: 370_000,
    incomePlans: [
      { expectedAmount: 1_850_000, savingsRate: 0.2 },
      { expectedAmount: 150_000, savingsRate: 0.5 },
      { expectedAmount: 300_000, savingsRate: 0.2 },
    ],
  }

  // 1. Default uses income percentages: 370k + 75k + 60k = 505k.
  const initial = summarizeCycle(cycle)
  assert.equal(initial.savings.isCustom, false)
  assert.equal(initial.savings.target, 505_000)
  assert.equal(initial.savings.defaultTarget, 505_000)
  assert.equal(initial.savingsVariance, -135_000)
  assert.equal(initial.allocation.unallocated, 1_145_000)
  assert.equal(
    initial.allocation.segments.find((s) => s.key === 'savings')?.amount,
    505_000,
  )

  // 2. User sets a custom savings target of K800,000.
  cycle = applySavedSavingsTarget(cycle, 800_000)
  const custom = summarizeCycle(cycle)
  assert.equal(custom.savings.isCustom, true)
  assert.equal(custom.savings.target, 800_000)
  assert.equal(custom.savings.defaultTarget, 505_000)
  assert.equal(custom.savingsVariance, -430_000)
  assert.equal(custom.allocation.unallocated, 850_000)
  assert.equal(
    custom.allocation.segments.find((s) => s.key === 'savings')?.amount,
    800_000,
  )
  // Spending split reflects the higher planned savings share (800k / 1450k = 55%).
  assert.equal(custom.split.parts.find((p) => p.key === 'savings')?.percent, 55)

  // 3. User sets a custom savings target above remaining income -> flags over-planned.
  cycle = applySavedSavingsTarget(cycle, 1_800_000)
  const overPlanned = summarizeCycle(cycle)
  assert.equal(overPlanned.savings.isCustom, true)
  assert.equal(overPlanned.allocation.unallocated, -150_000)

  // 4. User sets a custom savings target of K0 for a tight cycle.
  cycle = applySavedSavingsTarget(cycle, 0)
  const zeroTarget = summarizeCycle(cycle)
  assert.equal(zeroTarget.savings.isCustom, true)
  assert.equal(zeroTarget.savings.target, 0)
  assert.equal(zeroTarget.savingsVariance, 370_000)
  assert.equal(zeroTarget.allocation.unallocated, 1_650_000)

  // 5. Partial plan update (omitting savingsTarget) keeps the custom target intact.
  cycle = applySavedSavingsTarget(cycle, undefined)
  assert.equal(cycle.customSavingsTarget, 0)

  // 6. User switches back to percentages (null clears customSavingsTarget).
  cycle = applySavedSavingsTarget(cycle, null)
  // And updates an income source; percentage-based target dynamically follows.
  cycle = {
    ...cycle,
    expectedIncome: 2_500_000,
    incomePlans: [
      { expectedAmount: 2_000_000, savingsRate: 0.25 },
      { expectedAmount: 500_000, savingsRate: 0.2 },
    ],
  }
  const reset = summarizeCycle(cycle)
  assert.equal(reset.savings.isCustom, false)
  assert.equal(reset.savings.target, 600_000)
  assert.equal(reset.allocation.unallocated, 1_250_000)
})

test('e2e: cycle rollover keeps custom savings target and leaves percentage cycles dynamic', () => {
  const rateCycleNextTarget = resolveRolloverSavingsTarget(undefined)
  assert.equal(rateCycleNextTarget, undefined)
  assert.equal(
    resolveSavingsTarget({
      customSavingsTarget: rateCycleNextTarget,
      incomePlans: [{ expectedAmount: 1_500_000, savingsRate: 0.2 }],
    }).target,
    300_000,
  )

  const customCycleNextTarget = resolveRolloverSavingsTarget(600_000)
  assert.equal(customCycleNextTarget, 600_000)
  assert.deepEqual(
    resolveSavingsTarget({
      customSavingsTarget: customCycleNextTarget,
      incomePlans: [{ expectedAmount: 1_500_000, savingsRate: 0.2 }],
    }),
    {
      target: 600_000,
      defaultTarget: 300_000,
      isCustom: true,
    },
  )

  const zeroCycleNextTarget = resolveRolloverSavingsTarget(0)
  assert.equal(zeroCycleNextTarget, 0)
  assert.deepEqual(
    resolveSavingsTarget({
      customSavingsTarget: zeroCycleNextTarget,
      incomePlans: [{ expectedAmount: 1_500_000, savingsRate: 0.2 }],
    }),
    {
      target: 0,
      defaultTarget: 300_000,
      isCustom: true,
    },
  )
})
