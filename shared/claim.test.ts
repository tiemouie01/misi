import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  adjustPolarityChipLabel,
  assertDebtClaimMutable,
  assertDebtOpeningBalanceMutable,
  balanceAfterReplacement,
  claimActionLabel,
  claimAdjustDetail,
  claimAllowsFromSavings,
  claimBalanceDelta,
  claimCashKind,
  claimFeedTitle,
  claimForbidsAccount,
  computeDebtBalance,
  computeRunningHistory,
  debtBalanceSide,
  defaultClaimAction,
  describeMovementPreview,
  normalizeAdjustPolarity,
  normalizeClaimAction,
  normalizeDebtOpeningBalance,
  sortDebtsByBalance,
  summarizeDebtFlows,
} from './claim.ts'
import { formatK } from './money-format.ts'

test('archived debt movements must be unarchived before editing or deleting', () => {
  assert.doesNotThrow(() => assertDebtClaimMutable(undefined, 'edited'))
  assert.throws(
    () => assertDebtClaimMutable(Date.now(), 'edited'),
    /Archived debt movements cannot be edited; unarchive the debt first/,
  )
  assert.throws(
    () => assertDebtClaimMutable(Date.now(), 'deleted'),
    /Archived debt movements cannot be deleted; unarchive the debt first/,
  )
})

test('archived debts must be unarchived before changing opening balance', () => {
  assert.doesNotThrow(() => assertDebtOpeningBalanceMutable(undefined))
  assert.throws(
    () => assertDebtOpeningBalanceMutable(Date.now()),
    /Archived debts cannot change opening balance; unarchive the debt first/,
  )
})

test('signed balance crosses zero cleanly in both directions', () => {
  // You owe 10k (-10_000), give 15k (+15_000) => they owe you 5k (+5_000)
  assert.equal(
    computeDebtBalance(-10_000, [{ id: 'g1', action: 'give', amount: 15_000 }]),
    5_000,
  )
  // They owe you 15k (+15_000), they give 20k (-20_000) => you owe 5k (-5_000)
  assert.equal(
    computeDebtBalance(15_000, [
      { id: 'r1', action: 'receive', amount: 20_000 },
    ]),
    -5_000,
  )
})

test('excludeId ignores a movement when recomputing', () => {
  assert.equal(
    computeDebtBalance(
      0,
      [
        { id: 'r1', action: 'receive', amount: 50_000 },
        { id: 'g1', action: 'give', amount: 20_000 },
      ],
      'r1',
    ),
    20_000,
  )
})

test('adjust polarity shifts signed balance unambiguously', () => {
  assert.equal(
    claimBalanceDelta({
      action: 'adjust',
      amount: 2_000,
      adjustPolarity: 'toward_owed_to_you',
    }),
    2_000,
  )
  assert.equal(
    claimBalanceDelta({
      action: 'adjust',
      amount: 2_000,
      adjustPolarity: 'toward_you_owe',
    }),
    -2_000,
  )
})

test('legacy actions, directions, and adjust polarities normalize losslessly', () => {
  assert.equal(normalizeDebtOpeningBalance(10_000, 'you_owe'), -10_000)
  assert.equal(normalizeDebtOpeningBalance(25_000, 'owed_to_you'), 25_000)
  assert.equal(normalizeDebtOpeningBalance(-7_500), -7_500)

  assert.equal(normalizeClaimAction('lend'), 'give')
  assert.equal(normalizeClaimAction('repay'), 'give')
  assert.equal(normalizeClaimAction('borrow'), 'receive')
  assert.equal(normalizeClaimAction('collect'), 'receive')
  assert.equal(normalizeClaimAction('adjust'), 'adjust')

  // On legacy you_owe: increase = owe more (toward_you_owe), decrease = owe less (toward_owed_to_you)
  assert.equal(normalizeAdjustPolarity('increase', 'you_owe'), 'toward_you_owe')
  assert.equal(
    normalizeAdjustPolarity('decrease', 'you_owe'),
    'toward_owed_to_you',
  )
  // On legacy owed_to_you: increase = owed more (toward_owed_to_you), decrease = owed less (toward_you_owe)
  assert.equal(
    normalizeAdjustPolarity('increase', 'owed_to_you'),
    'toward_owed_to_you',
  )
  assert.equal(
    normalizeAdjustPolarity('decrease', 'owed_to_you'),
    'toward_you_owe',
  )

  // Equivalent signed fold of legacy you_owe debt:
  // Opening 10k, repay 4k, borrow 2k, adjust down 1k => remaining 7k you owe (-7_000)
  assert.equal(
    computeDebtBalance(normalizeDebtOpeningBalance(10_000, 'you_owe'), [
      { action: 'repay', amount: 4_000, legacyDirection: 'you_owe' },
      { action: 'borrow', amount: 2_000, legacyDirection: 'you_owe' },
      {
        action: 'adjust',
        amount: 1_000,
        adjustPolarity: 'decrease',
        legacyDirection: 'you_owe',
      },
    ]),
    -7_000,
  )
})

test('cash kind, account rules, and default action follow signed flow', () => {
  assert.equal(claimCashKind('give'), 'out')
  assert.equal(claimCashKind('receive'), 'in')
  assert.equal(claimCashKind('adjust'), null)
  assert.equal(claimCashKind('repay'), 'out')
  assert.equal(claimCashKind('collect'), 'in')

  assert.equal(claimForbidsAccount('adjust'), true)
  assert.equal(claimForbidsAccount('give'), false)
  assert.equal(claimAllowsFromSavings('give', true), true)
  assert.equal(claimAllowsFromSavings('give', false), false)
  assert.equal(claimAllowsFromSavings('receive', true), false)

  assert.equal(defaultClaimAction(-5_000), 'give')
  assert.equal(defaultClaimAction(0), 'give')
  assert.equal(defaultClaimAction(5_000), 'receive')

  assert.equal(debtBalanceSide(-1), 'you_owe')
  assert.equal(debtBalanceSide(0), 'settled')
  assert.equal(debtBalanceSide(1), 'owed_to_you')
})

test('feed titles, action labels, and adjust chip labels are clear', () => {
  assert.equal(claimFeedTitle('give', 'Chisomo'), 'Gave to Chisomo')
  assert.equal(claimFeedTitle('receive', 'Chisomo'), 'Received from Chisomo')
  assert.equal(claimFeedTitle('adjust', 'NBS car'), 'Adjusted · NBS car')

  assert.equal(claimActionLabel('give'), 'You gave')
  assert.equal(claimActionLabel('receive'), 'They gave')
  assert.equal(claimActionLabel('adjust'), 'Adjust')

  assert.equal(
    adjustPolarityChipLabel('toward_owed_to_you', -10_000),
    'You owe less',
  )
  assert.equal(
    adjustPolarityChipLabel('toward_you_owe', -10_000),
    'You owe more',
  )
  assert.equal(
    adjustPolarityChipLabel('toward_owed_to_you', 10_000),
    'They owe more',
  )
  assert.equal(
    adjustPolarityChipLabel('toward_you_owe', 10_000),
    'They owe less',
  )
  assert.equal(adjustPolarityChipLabel('toward_owed_to_you', 0), 'They owe you')
  assert.equal(adjustPolarityChipLabel('toward_you_owe', 0), 'You owe them')

  assert.equal(claimAdjustDetail('toward_owed_to_you'), 'Toward owed to you')
  assert.equal(claimAdjustDetail('toward_you_owe'), 'Toward you owe')
})

test('describeMovementPreview explains partial payoff, exact payoff, crossing zero, and lending/borrowing', () => {
  assert.deepEqual(
    describeMovementPreview({
      currentBalance: -10_000,
      nextBalance: -6_000,
      action: 'give',
      amount: 4_000,
      debtName: 'Ama',
      formatAmount: formatK,
    }),
    { verb: 'Repay', summary: 'You owe K10,000 → You owe K6,000' },
  )

  assert.deepEqual(
    describeMovementPreview({
      currentBalance: -10_000,
      nextBalance: 0,
      action: 'give',
      amount: 10_000,
      debtName: 'Ama',
      formatAmount: formatK,
    }),
    { verb: 'Pay off', summary: 'You owe K10,000 → Settled' },
  )

  assert.deepEqual(
    describeMovementPreview({
      currentBalance: -10_000,
      nextBalance: 5_000,
      action: 'give',
      amount: 15_000,
      debtName: 'Ama',
      formatAmount: formatK,
    }),
    {
      verb: 'Give',
      summary: 'Clears K10,000 you owed · Ama will owe you K5,000',
    },
  )

  assert.deepEqual(
    describeMovementPreview({
      currentBalance: 15_000,
      nextBalance: -5_000,
      action: 'receive',
      amount: 20_000,
      debtName: 'Ama',
      formatAmount: formatK,
    }),
    {
      verb: 'Receive',
      summary: 'Clears K15,000 owed to you · You’ll owe Ama K5,000',
    },
  )

  assert.deepEqual(
    describeMovementPreview({
      currentBalance: 0,
      nextBalance: 10_000,
      action: 'give',
      amount: 10_000,
      debtName: 'Ama',
      formatAmount: formatK,
    }),
    { verb: 'Lend', summary: 'Settled → Ama will owe you K10,000' },
  )
})

test('balanceAfterReplacement accounts for edited movement', () => {
  assert.equal(
    balanceAfterReplacement(-10_000, { action: 'give', amount: 15_000 }),
    5_000,
  )
  assert.equal(
    balanceAfterReplacement(
      -10_000,
      { action: 'give', amount: 8_000 },
      { action: 'give', amount: 5_000 },
    ),
    -7_000,
  )
})

test('computeRunningHistory attaches balanceAfter chronologically and returns newest first', () => {
  const history = computeRunningHistory(-10_000, [
    { id: 'm2', action: 'receive', amount: 8_000, occurredAt: 200 },
    { id: 'm1', action: 'give', amount: 15_000, occurredAt: 100 },
  ])
  assert.deepEqual(
    history.map((item) => ({ id: item.id, balanceAfter: item.balanceAfter })),
    [
      { id: 'm2', balanceAfter: -3_000 },
      { id: 'm1', balanceAfter: 5_000 },
    ],
  )
})

test('summarizeDebtFlows sums give and receive separately', () => {
  assert.deepEqual(
    summarizeDebtFlows([
      { action: 'give', amount: 15_000 },
      { action: 'receive', amount: 8_000 },
      { action: 'give', amount: 2_500 },
      { action: 'adjust', amount: 1_000, adjustPolarity: 'toward_owed_to_you' },
    ]),
    { totalGiven: 17_500, totalReceived: 8_000 },
  )
})

test('lists sort by absolute balance descending then name', () => {
  const sorted = sortDebtsByBalance([
    { name: 'Settled', balance: 0 },
    { name: 'Zola', balance: 10_000 },
    { name: 'Chisomo', balance: -50_000 },
    { name: 'Abel', balance: 50_000 },
  ])
  assert.deepEqual(
    sorted.map((debt) => debt.name),
    ['Abel', 'Chisomo', 'Zola', 'Settled'],
  )
})
