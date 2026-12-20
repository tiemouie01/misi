import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  computeBudgetAllocation,
  defaultSavingsTargetFromPlans,
  evaluateCategoryBudget,
  resolveRolloverSavingsTarget,
  resolveSavingsTarget,
} from './budget-summary.ts'

test('allocation uses spending limit for unallocated and totals 100%', () => {
  const result = computeBudgetAllocation({
    expectedIncome: 1_200_000,
    spendingLimit: 600_000,
    needsPlanned: 300_000,
    wantsPlanned: 150_000,
    plannedSavings: 300_000,
  })

  assert.equal(result.unassignedSpending, 150_000)
  assert.equal(result.unallocated, 300_000)
  assert.deepEqual(
    result.segments.map((segment) => [segment.key, segment.amount]),
    [
      ['needs', 300_000],
      ['wants', 150_000],
      ['otherSpending', 150_000],
      ['savings', 300_000],
      ['unallocated', 300_000],
    ],
  )
  assert.equal(
    result.segments.reduce((sum, segment) => sum + segment.percent, 0),
    100,
  )
})

test('allocation reports negative unallocated when plans exceed expected income', () => {
  const result = computeBudgetAllocation({
    expectedIncome: 700_000,
    spendingLimit: 600_000,
    needsPlanned: 400_000,
    wantsPlanned: 200_000,
    plannedSavings: 200_000,
  })

  assert.equal(result.unallocated, -100_000)
  assert.equal(
    result.segments.find((segment) => segment.key === 'unallocated')?.amount,
    100_000,
  )
})

test('closed cycles never trigger future-tense watch forecasts', () => {
  const ninetyPercent = evaluateCategoryBudget({
    planned: 200_000,
    spent: 180_000,
    daysElapsed: 31,
    totalDays: 31,
    isClosed: true,
  })
  assert.equal(ninetyPercent.status, 'on-track')
  assert.equal(ninetyPercent.forecastKind, 'closed-left')

  const exact = evaluateCategoryBudget({
    planned: 200_000,
    spent: 200_000,
    daysElapsed: 31,
    totalDays: 31,
    isClosed: true,
  })
  assert.equal(exact.status, 'on-track')
  assert.equal(exact.forecastKind, 'closed-exact')

  const unused = evaluateCategoryBudget({
    planned: 200_000,
    spent: 0,
    daysElapsed: 31,
    totalDays: 31,
    isClosed: true,
  })
  assert.equal(unused.status, 'not-started')
  assert.equal(unused.forecastKind, 'closed-empty')
})

test('open cycle at 100% spent reports budget used up instead of moving fast', () => {
  const usedUp = evaluateCategoryBudget({
    planned: 200_000,
    spent: 200_000,
    daysElapsed: 1,
    totalDays: 31,
    isClosed: false,
  })
  assert.equal(usedUp.status, 'watch')
  assert.equal(usedUp.forecastKind, 'used-up')
})

test('defaultSavingsTargetFromPlans sums each income plan by its savings rate', () => {
  assert.equal(
    defaultSavingsTargetFromPlans([
      { expectedAmount: 1_850_000, savingsRate: 0.2 },
      { expectedAmount: 150_000, savingsRate: 0.5 },
      { expectedAmount: 300_000, savingsRate: 0.2 },
    ]),
    505_000,
  )
  assert.equal(defaultSavingsTargetFromPlans(undefined), 0)
  assert.equal(
    defaultSavingsTargetFromPlans([
      { expectedAmount: -100, savingsRate: 0.5 },
      { expectedAmount: 100_000, savingsRate: Number.NaN },
    ]),
    0,
  )
})

test('resolveSavingsTarget defaults to percentages and honors custom overrides including zero', () => {
  const plans = [
    { expectedAmount: 1_000_000, savingsRate: 0.2 },
    { expectedAmount: 200_000, savingsRate: 0.5 },
  ]

  assert.deepEqual(resolveSavingsTarget({ incomePlans: plans }), {
    target: 300_000,
    defaultTarget: 300_000,
    isCustom: false,
  })
  assert.deepEqual(
    resolveSavingsTarget({ customSavingsTarget: null, incomePlans: plans }),
    {
      target: 300_000,
      defaultTarget: 300_000,
      isCustom: false,
    },
  )
  assert.deepEqual(
    resolveSavingsTarget({ customSavingsTarget: 450_000, incomePlans: plans }),
    {
      target: 450_000,
      defaultTarget: 300_000,
      isCustom: true,
    },
  )
  assert.deepEqual(
    resolveSavingsTarget({ customSavingsTarget: 0, incomePlans: plans }),
    {
      target: 0,
      defaultTarget: 300_000,
      isCustom: true,
    },
  )
  assert.deepEqual(
    resolveSavingsTarget({ customSavingsTarget: -50, incomePlans: plans }),
    {
      target: 300_000,
      defaultTarget: 300_000,
      isCustom: false,
    },
  )
})

test('resolveRolloverSavingsTarget carries forward custom targets and keeps rate-based cycles dynamic', () => {
  assert.equal(resolveRolloverSavingsTarget(undefined), undefined)
  assert.equal(resolveRolloverSavingsTarget(500_000), 500_000)
  assert.equal(resolveRolloverSavingsTarget(0), 0)
  assert.equal(resolveRolloverSavingsTarget(-10), undefined)
})
