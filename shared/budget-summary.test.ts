import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  computeBudgetAllocation,
  evaluateCategoryBudget,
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

test('allocation excludes investment returns from free unallocated income', () => {
  const result = computeBudgetAllocation({
    expectedIncome: 1_450_000,
    investmentIncome: 150_000,
    spendingLimit: 600_000,
    needsPlanned: 300_000,
    wantsPlanned: 150_000,
    plannedSavings: 300_000,
  })

  assert.equal(result.spendableIncome, 1_300_000)
  assert.equal(result.unallocated, 400_000)
  const investments = result.segments.find(
    (segment) => segment.key === 'investments',
  )
  assert.equal(investments?.amount, 150_000)
  assert.equal(
    result.segments.reduce((sum, segment) => sum + segment.percent, 0),
    100,
  )
})

test('allocation reports negative unallocated when plans exceed spendable income', () => {
  const result = computeBudgetAllocation({
    expectedIncome: 800_000,
    investmentIncome: 100_000,
    spendingLimit: 600_000,
    needsPlanned: 400_000,
    wantsPlanned: 200_000,
    plannedSavings: 200_000,
  })

  assert.equal(result.spendableIncome, 700_000)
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
