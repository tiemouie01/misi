import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  createRequestId,
  draftToPayload,
  draftToQuickAddInitial,
  isRequestId,
  payloadToDraft,
  requestContent,
} from './transaction-draft.ts'

import type {
  TransactionDraft,
  TransactionPayload,
} from './transaction-draft.ts'

const RATE = 1735
const requestId = '0f8e7c1a-3f52-4c0e-9a51-5b8d1c7e2a90'
const base = {
  requestId,
  source: 'text' as const,
  currency: 'MWK' as const,
  occurredAt: 1_790_000_000_000,
  note: 'synthetic',
  unresolved: [],
}

const drafts: Record<string, TransactionDraft> = {
  'MWK expense': {
    ...base,
    type: 'expense',
    amount: 1500.55,
    payee: 'Minibus',
    categoryId: 'transport',
    suggestedCategoryId: 'groceries',
    accountId: 'cash',
    items: 'fare',
    excludeFromBudget: true,
    fromSavings: false,
  },
  'USD expense': {
    ...base,
    type: 'expense',
    currency: 'USD',
    amount: 12.34,
    payee: 'Dollar fare',
    categoryId: 'transport',
    accountId: 'dollar',
  },
  income: {
    ...base,
    type: 'income',
    amount: 250_000,
    payee: 'Studio',
    accountId: 'nbs',
    sourceId: 'source',
  },
  'USD transfer': {
    ...base,
    type: 'transfer',
    currency: 'USD',
    amount: 20,
    accountId: 'dollar',
    toAccountId: 'nbs',
    fromSavings: true,
  },
  allocation: {
    ...base,
    type: 'allocation',
    amount: 40_000,
    payee: 'Auto-save',
  },
  'claim on an existing debt': {
    ...base,
    type: 'claim',
    amount: 30_000,
    debtId: 'debt',
    restoreArchivedDebt: true,
    claimAction: 'give',
    accountId: 'cash',
    fromSavings: true,
  },
  'claim on a new debt': {
    ...base,
    type: 'claim',
    amount: 5000,
    newDebtName: 'Chisomo',
    claimAction: 'adjust',
    adjustPolarity: 'toward_you_owe',
  },
}

/** Drops absent fields, as sending them to Convex does. */
function sent<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

for (const [name, draft] of Object.entries(drafts)) {
  test(`${name} round-trips through the save payload`, () => {
    const payload = draftToPayload(draft, RATE)
    const { currency = 'MWK', source } = draft
    const back = payloadToDraft(
      { ...payload, requestId },
      source,
      currency,
      RATE,
    )
    assert.deepEqual(sent(back), draft)
    assert.deepEqual(sent(draftToPayload(back, RATE)), sent(payload))
  })
}

test('payload amounts are MWK and drafts keep the native amount', () => {
  assert.equal(draftToPayload(drafts['USD expense'], RATE).amount, 21_409.9)
  assert.equal(draftToPayload(drafts['MWK expense'], RATE).amount, 1500.55)
  // Whole cents survive the trip at rates with awkward rounding.
  for (const usdRate of [1735, 1733.33, 1000.01]) {
    for (let cents = 1; cents <= 5000; cents += 7) {
      const draft = { ...drafts['USD expense'], amount: cents / 100 }
      const payload = { ...draftToPayload(draft, usdRate), requestId }
      assert.equal(
        payloadToDraft(payload, 'text', 'USD', usdRate).amount,
        cents / 100,
      )
    }
  }
})

test('an unsettled draft never becomes a payload', () => {
  const draft = drafts['MWK expense']
  for (const bad of [
    { ...draft, unresolved: ['account' as const] },
    { ...draft, amount: undefined },
    { ...draft, currency: undefined },
  ]) {
    assert.throws(() => draftToPayload(bad, RATE), /Draft/)
  }
  assert.throws(
    () => draftToPayload({ ...draft, currency: 'USD' }, 0),
    /USD rate/,
  )
})

test('drafts open in Quick Add with a native amount and their request ID', () => {
  assert.deepEqual(draftToQuickAddInitial(drafts['USD expense']), {
    requestId,
    mode: 'expense',
    amount: 12.34,
    amountCurrency: 'USD',
    occurredAt: base.occurredAt,
    note: 'synthetic',
    payee: 'Dollar fare',
    categoryId: 'transport',
    accountId: 'dollar',
  })
})

test('Quick Add never opens with an amount it would read as another currency', () => {
  const noCurrency = draftToQuickAddInitial({
    ...drafts['MWK expense'],
    currency: undefined,
  })
  const usdClaim = draftToQuickAddInitial({
    ...drafts['claim on a new debt'],
    currency: 'USD',
  })
  for (const initial of [noCurrency, usdClaim]) {
    assert.equal('amount' in initial, false)
    assert.equal('amountCurrency' in initial, false)
    assert.equal(initial.requestId, requestId)
  }
})

test('Quick Add refuses an allocation draft', () => {
  assert.throws(
    () => draftToQuickAddInitial(drafts.allocation),
    /created from Spendable/,
  )
})

test('request IDs are distinct and only well-formed ones are accepted', () => {
  const ids = Array.from({ length: 50 }, createRequestId)
  assert.equal(new Set(ids).size, 50)
  assert.ok(ids.every(isRequestId))
  assert.ok(isRequestId('ab'.repeat(16)))
  for (const bad of [
    '',
    'short',
    'x'.repeat(65),
    `${requestId}\n`,
    `a b${requestId}`,
  ]) {
    assert.equal(isRequestId(bad), false, JSON.stringify(bad))
  }
})

test('a replay matches whatever does not reach the ledger entry', () => {
  const expense = draftToPayload(drafts['MWK expense'], RATE)
  const same: TransactionPayload[] = [
    { ...expense, requestId: 'another-request-id' },
    { ...expense, suggestedCategoryId: undefined },
    { ...expense, fromSavings: undefined },
    Object.fromEntries(
      Object.entries(expense).reverse(),
    ) as unknown as TransactionPayload,
  ]
  for (const payload of same) {
    assert.equal(requestContent(payload), requestContent(expense))
  }
  const claim = draftToPayload(drafts['claim on an existing debt'], RATE)
  assert.equal(
    requestContent({ ...claim, payee: 'Renamed' }),
    requestContent(claim),
  )
})

test('any edit to the entry changes its content', () => {
  const edits: Record<string, Partial<TransactionPayload>[]> = {
    'MWK expense': [
      { type: 'income' },
      { amount: 1500.56 },
      { payee: 'Bus' },
      { categoryId: 'groceries' },
      { accountId: 'nbs' },
      { items: undefined },
      { note: 'other' },
      { occurredAt: base.occurredAt + 1 },
      { excludeFromBudget: false },
      { fromSavings: true },
    ],
    income: [{ sourceId: 'other' }],
    'USD transfer': [{ toAccountId: 'cash' }],
    'claim on an existing debt': [
      { debtId: 'other' },
      { claimAction: 'receive' },
      { restoreArchivedDebt: undefined },
    ],
    'claim on a new debt': [
      { newDebtName: 'Mary' },
      { adjustPolarity: 'toward_owed_to_you' },
    ],
  }
  for (const [name, changes] of Object.entries(edits)) {
    const payload = draftToPayload(drafts[name], RATE)
    for (const change of changes) {
      assert.notEqual(
        requestContent({ ...payload, ...change }),
        requestContent(payload),
        `${name} ${JSON.stringify(change)}`,
      )
    }
  }
})
