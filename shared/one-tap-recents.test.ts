import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ONE_TAP_RECENTS_LIMIT,
  categoryUsageFromLogs,
  expenseTemplatesFromLogs,
  rankExpenseTemplates,
  oneTapRecentKey,
  oneTapRecentsFromLogs,
  sortByUsage,
} from './one-tap-recents.ts'

import type { OneTapRecentLog } from './one-tap-recents.ts'

function expense(
  overrides: Partial<OneTapRecentLog> &
    Pick<OneTapRecentLog, 'payee' | 'amount' | 'occurredAt'>,
): OneTapRecentLog {
  return {
    type: 'expense',
    categoryId: 'transport',
    accountId: 'airtel',
    ...overrides,
  }
}

test('ranks payee and category pairs by how often they were logged', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'Chipiku', amount: 42_000, occurredAt: 1 }),
    expense({
      payee: 'Airtime',
      amount: 5_000,
      categoryId: 'airtime',
      occurredAt: 2,
    }),
    expense({
      payee: 'Airtime',
      amount: 5_000,
      categoryId: 'airtime',
      occurredAt: 3,
    }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 4 }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 5 }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 6 }),
  ])

  assert.deepEqual(
    recents.map((recent) => recent.payee),
    ['Minibus', 'Airtime', 'Chipiku'],
  )
  assert.equal(recents[0]?.amount, 3_500)
})

test('uses the most common amount for a frequent payee', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'Minibus', amount: 4_000, occurredAt: 1 }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 2 }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 3 }),
    expense({ payee: 'Minibus', amount: 4_000, occurredAt: 4 }),
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 5 }),
  ])

  assert.equal(recents[0]?.payee, 'Minibus')
  assert.equal(recents[0]?.amount, 3_500)
})

test('breaks amount ties with the more recent amount', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 1 }),
    expense({ payee: 'Minibus', amount: 4_000, occurredAt: 2 }),
  ])

  assert.equal(recents[0]?.amount, 4_000)
})

test('breaks frequency ties with the more recently used payee', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'Minibus', amount: 3_500, occurredAt: 1 }),
    expense({
      payee: 'Airtime',
      amount: 5_000,
      categoryId: 'airtime',
      occurredAt: 2,
    }),
  ])

  assert.equal(recents[0]?.payee, 'Airtime')
  assert.equal(recents[1]?.payee, 'Minibus')
})

test('treats the same payee with different spelling as one habit', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'minibus', amount: 3_500, occurredAt: 1 }),
    expense({ payee: '  MiniBus  ', amount: 3_500, occurredAt: 2 }),
  ])

  assert.equal(recents.length, 1)
  assert.equal(recents[0]?.payee, 'MiniBus')
})

test('uses the latest account for the usual amount', () => {
  const recents = oneTapRecentsFromLogs([
    expense({
      payee: 'Minibus',
      amount: 3_500,
      accountId: 'airtel',
      occurredAt: 1,
    }),
    expense({
      payee: 'Minibus',
      amount: 3_500,
      accountId: 'cash',
      occurredAt: 2,
    }),
  ])

  assert.equal(recents[0]?.accountId, 'cash')
})

test('skips logs that cannot become a one-tap expense', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'Salary', amount: 10_000, type: 'income', occurredAt: 8 }),
    expense({
      payee: 'Transfer',
      amount: 10_000,
      type: 'transfer',
      occurredAt: 7,
    }),
    expense({
      payee: 'Adjustment',
      amount: 10_000,
      adjustment: true,
      occurredAt: 6,
    }),
    expense({
      payee: 'Auto-save',
      amount: 10_000,
      autoSave: true,
      occurredAt: 5,
    }),
    expense({ payee: '   ', amount: 10_000, occurredAt: 4 }),
    expense({
      payee: 'No category',
      amount: 10_000,
      categoryId: undefined,
      occurredAt: 3,
    }),
    expense({
      payee: 'No account',
      amount: 10_000,
      accountId: undefined,
      occurredAt: 2,
    }),
    expense({ payee: 'Zero', amount: 0, occurredAt: 1 }),
  ])

  assert.deepEqual(recents, [])
})

test('ignores logs older than the recency window', () => {
  const recents = oneTapRecentsFromLogs(
    [
      expense({ payee: 'Old minibus', amount: 3_500, occurredAt: 1 }),
      expense({ payee: 'Recent airtime', amount: 5_000, occurredAt: 20 }),
    ],
    { sinceOccurredAt: 10 },
  )

  assert.deepEqual(
    recents.map((recent) => recent.payee),
    ['Recent airtime'],
  )
})

test('caps the list at the default one-tap limit', () => {
  const recents = oneTapRecentsFromLogs([
    expense({ payee: 'One', amount: 1, occurredAt: 1 }),
    expense({ payee: 'Two', amount: 2, occurredAt: 2 }),
    expense({ payee: 'Three', amount: 3, occurredAt: 3 }),
    expense({ payee: 'Four', amount: 4, occurredAt: 4 }),
  ])

  assert.equal(recents.length, ONE_TAP_RECENTS_LIMIT)
  assert.deepEqual(
    recents.map((recent) => recent.payee),
    ['Four', 'Three', 'Two'],
  )
})

test('builds a stable key for chips with the same payee', () => {
  assert.equal(
    oneTapRecentKey({
      payee: 'Minibus',
      amount: 3_500,
      categoryId: 'transport',
    }),
    oneTapRecentKey({
      payee: 'minibus',
      amount: 3_500,
      categoryId: 'transport',
    }),
  )
})

test('ranks categories by expense count, then recency, skipping adjustments', () => {
  assert.deepEqual(
    categoryUsageFromLogs([
      expense({
        payee: 'Chipiku',
        amount: 1,
        categoryId: 'groceries',
        occurredAt: 1,
      }),
      expense({ payee: 'Minibus', amount: 1, occurredAt: 2 }),
      expense({ payee: 'Minibus', amount: 1, occurredAt: 3 }),
      expense({
        payee: 'Airtime',
        amount: 1,
        categoryId: 'airtime',
        occurredAt: 4,
      }),
      expense({
        payee: 'Fix',
        amount: 1,
        categoryId: 'adjustment',
        occurredAt: 5,
        adjustment: true,
      }),
      {
        type: 'income',
        payee: 'Salary',
        amount: 1,
        categoryId: 'salary',
        occurredAt: 6,
      },
    ]),
    ['transport', 'airtime', 'groceries'],
  )
})

test('sorts items by usage rank, keeping unused items in original order', () => {
  const items = ['food', 'rent', 'transport', 'airtime', 'fun'].map((key) => ({
    key,
  }))
  assert.deepEqual(
    sortByUsage(items, ['transport', 'gone', 'food']).map((item) => item.key),
    ['transport', 'food', 'rent', 'airtime', 'fun'],
  )
})

const accounts = [
  { id: 'airtel', currency: 'MWK', archived: false },
  { id: 'cash', currency: 'MWK', archived: false },
  { id: 'bank', currency: 'USD', archived: false },
] as const
const currencies = new Map(accounts.map((a) => [a.id, a.currency]))

test('an exact fare outside the usual three wins only in its own currency', () => {
  const logs = [
    expense({ payee: 'Fare', amount: 1500, occurredAt: 1 }),
    expense({ payee: 'Lunch', amount: 3000, occurredAt: 2 }),
    expense({ payee: 'Fuel', amount: 50000, occurredAt: 3 }),
    expense({ payee: 'Data', amount: 5000, occurredAt: 4 }),
    expense({
      payee: 'Hotel',
      amount: 3000000,
      fxRate: 2000,
      accountId: 'bank',
      occurredAt: 5,
    }),
    expense({
      payee: 'Hotel',
      amount: 2250000,
      fxRate: 1500,
      accountId: 'bank',
      occurredAt: 6,
    }),
  ]
  const templates = expenseTemplatesFromLogs(logs, currencies)
  assert.deepEqual(
    rankExpenseTemplates(templates, 1500, 'MWK', accounts).map((t) => t.payee),
    ['Fare', 'Data', 'Fuel'],
  )
  const dollars = rankExpenseTemplates(templates, 1500, 'USD', accounts)
  assert.deepEqual(
    dollars.map((t) => t.payee),
    ['Hotel'],
  )
  assert.deepEqual(dollars[0].amounts, [
    { amount: 1500, count: 2, lastOccurredAt: 6 },
  ])
  assert.deepEqual(
    oneTapRecentsFromLogs(logs).map((t) => t.payee),
    ['Hotel', 'Data', 'Fuel'],
  )
})

test('templates combine variable amounts but keep accounts and categories distinct', () => {
  const templates = expenseTemplatesFromLogs(
    [
      expense({ payee: ' Fuel ', amount: 50000, occurredAt: 1 }),
      expense({ payee: 'FUEL', amount: 40000, occurredAt: 2 }),
      expense({
        payee: 'Fuel',
        amount: 25000,
        accountId: 'cash',
        occurredAt: 3,
      }),
      expense({
        payee: 'Fuel',
        amount: 35000,
        categoryId: 'work',
        occurredAt: 4,
      }),
    ],
    currencies,
  )
  assert.equal(templates.length, 3)
  assert.equal(templates[0].amounts.length, 2)
  assert.equal(
    rankExpenseTemplates(templates, 25000, 'MWK', accounts)[0].accountId,
    'cash',
  )
  assert.equal(
    rankExpenseTemplates(templates, 20000, 'MWK', accounts)[0].payee,
    'FUEL',
  )
})

test('templates exclude unusable rates, missing and archived accounts and ineligible history', () => {
  const fare = expense({ payee: 'Fare', amount: 1500, occurredAt: 5 })
  const templates = expenseTemplatesFromLogs(
    [
      fare,
      { ...fare, accountId: 'bank' },
      { ...fare, accountId: 'gone' },
      { ...fare, occurredAt: 1 },
      { ...fare, autoSave: true },
      { ...fare, adjustment: true },
    ],
    currencies,
    2,
  )
  assert.equal(templates.length, 1)
  assert.equal(templates[0].amounts[0].count, 1)
  assert.deepEqual(
    rankExpenseTemplates(
      templates,
      1500,
      'MWK',
      accounts.map((a) => ({ ...a, archived: true })),
    ),
    [],
  )
})
