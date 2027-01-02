import { test } from 'node:test'
import assert from 'node:assert/strict'

import { claimBalanceDelta } from './claim.ts'
import {
  MAX_TEXT_ENTRY_LENGTH,
  carryTextAmount,
  parseTextEntry,
} from './text-entry.ts'
import type { TextEntryContext } from './text-entry.ts'
import type { DraftField } from './transaction-draft.ts'

/** A time in Blantyre, which is UTC+2 all year. */
const at = (year: number, month: number, day: number, hour = 12, minute = 0) =>
  Date.UTC(year, month - 1, day, hour - 2, minute)

const account = (
  id: string,
  name: string,
  currency: 'MWK' | 'USD' = 'MWK',
  archived = false,
) => ({ id, name, currency, archived })
const category = (key: string, name: string, archived = false) => ({
  key,
  name,
  isSystem: key === 'adjustment',
  archived,
})
const debt = (id: string, name: string, archived = false) => ({
  id,
  name,
  archived,
})

const context: TextEntryContext = {
  // Tuesday 29 December 2026, 10:00
  now: at(2026, 12, 29, 10),
  requestId: 'request-1',
  accounts: [
    account('cash', 'Cash'),
    account('nbs', 'NBS Bank'),
    account('airtel', 'Airtel Money'),
    account('usd', 'Dollar', 'USD'),
    account('old', 'FDH Bank', 'MWK', true),
  ],
  categories: [
    category('groceries', 'Groceries'),
    category('transport', 'Minibus & transport'),
    category('eating-out', 'Eating out'),
    category('airtime', 'Airtime & data'),
    category('gone', 'Hobbies', true),
    category('adjustment', 'Adjustment'),
  ],
  aliases: [
    {
      alias: 'food',
      payee: 'Corner Café',
      categoryId: 'groceries',
      accountId: 'cash',
    },
    {
      alias: 'food',
      payee: 'Lunch',
      categoryId: 'eating-out',
      accountId: 'nbs',
    },
    {
      alias: 'bus 32',
      payee: 'Minibus',
      categoryId: 'transport',
      accountId: 'cash',
    },
  ],
  templates: [
    { payee: 'Puma Fuel', categoryId: 'transport', accountId: 'nbs' },
    { payee: 'Dollar fare', categoryId: 'transport', accountId: 'usd' },
    { payee: 'Shop 24', categoryId: 'groceries', accountId: 'cash' },
    { payee: 'Friday Market', categoryId: 'groceries', accountId: 'cash' },
  ],
  incomeSources: [
    { id: 'acme', name: 'Acme Salary' },
    { id: 'tutoring', name: 'Tutoring' },
  ],
  debts: [
    debt('john-b', 'John Banda'),
    debt('john-p', 'John Phiri'),
    debt('mary', 'Mary'),
    debt('car', 'Car loan'),
    debt('peter', 'Peter', true),
  ],
}

function read(text: string, changes: Partial<TextEntryContext> = {}) {
  const result = parseTextEntry(text, { ...context, ...changes })
  assert.ok(result.ok, `${text}: ${result.ok ? '' : result.reason}`)
  return result
}
function reason(text: string, changes: Partial<TextEntryContext> = {}) {
  const result = parseTextEntry(text, { ...context, ...changes })
  assert.ok(!result.ok, `${text} should not have been read`)
  return result.reason
}
/** Checks the given fields and the exact set of unresolved ones. */
function expectDraft(
  text: string,
  fields: Record<string, unknown>,
  unresolved: DraftField[] = [],
  changes: Partial<TextEntryContext> = {},
) {
  const { draft } = read(text, changes)
  for (const [key, value] of Object.entries(fields)) {
    assert.deepEqual(
      (draft as unknown as Record<string, unknown>)[key],
      value,
      `${text}: ${key}`,
    )
  }
  assert.deepEqual([...draft.unresolved].sort(), [...unresolved].sort(), text)
  return draft
}

/** Text whose only open question is the amount, or nothing. */
const amountOf = (typed: string) => {
  const { draft } = read(`Puma Fuel ${typed}`)
  return draft.unresolved.includes('amount') ? null : draft.amount
}

test('reads the example as K50,000 on the previous Blantyre date', () => {
  const draft = expectDraft(
    'Fuel 50k NBS yesterday',
    {
      type: 'expense',
      source: 'text',
      requestId: 'request-1',
      amount: 50_000,
      currency: 'MWK',
      accountId: 'nbs',
      payee: 'Fuel',
      categoryId: undefined,
      occurredAt: at(2026, 12, 28),
    },
    ['category'],
  )
  assert.equal(
    'suggestedCategoryId' in draft && draft.suggestedCategoryId,
    undefined,
  )
})

test('amount notations agree, with K as kwacha in front and thousands behind', () => {
  for (const typed of [
    ...['50k', '50K', 'K50,000', 'K50k', 'MWK 50000', 'MK50,000', 'k 50,000'],
    ...['50 k', '50 thousand', '50000 kwacha', '50,000.00', '50k.'],
  ])
    assert.equal(amountOf(typed), 50_000, typed)
  assert.equal(amountOf('K50'), 50)
  assert.equal(amountOf('1.5m'), 1_500_000)
  assert.equal(amountOf('1.525m'), 1_525_000)
  assert.equal(amountOf('1.1k'), 1100)
  assert.equal(amountOf('1,500'), 1500)
  assert.equal(amountOf('1500.50'), 1500.5)
  assert.equal(amountOf('1,234,567.89'), 1_234_567.89)
  assert.equal(amountOf('0.50'), 0.5)
  assert.equal(amountOf('999,999,999.99'), 999_999_999.99)
})

test('dollar notations keep dollars and never become kwacha', () => {
  for (const typed of ['$20', 'USD 20', '20 dollars', 'US$20', '20usd', '$ 20'])
    expectDraft(
      `Taxi ${typed}`,
      { amount: 20, currency: 'USD', accountId: 'usd' },
      ['category'],
    )
  expectDraft('Taxi $1.5k', { amount: 1500, currency: 'USD' }, ['category'])
})

test('rejects negative, zero, malformed and oversized amounts', () => {
  for (const typed of [
    ...['-50k', '\u221250k', '-K50', 'K-50', '(500)', '0', '0k', 'K0.00'],
    ...['1,50', '1,5000', '15,00,000', '1.500', '1.2.3', '1..5', '007'],
    ...['1,234.567', '1.2345k', '1000m', '1,000,000,000', '99999999999999999'],
    ...['50-60k', '50k+10k', '12500+12500', '2x500', '~50k', '£20', '٥٠٠'],
    ...['1\u00bdk', '５０', '1 500 000', '50 000', '1e5'],
  ])
    assert.equal(amountOf(typed), null, typed)
})

test('two amounts are never picked from', () => {
  for (const text of ['Fuel 50k 20k', 'Fuel 50k NBS 20k', '2 beers 5000']) {
    const { draft, typed } = read(text)
    assert.equal(draft.amount, undefined, text)
    assert.ok(draft.unresolved.includes('amount'), text)
    assert.ok(typed.amount, text)
  }
  assert.equal(read('Fuel 50k 20k').typed.amount, '50k 20k')
  assert.ok(read('Shirts 5000 each').draft.unresolved.includes('amount'))
})

test('digits in a name or quantity are not the amount', () => {
  expectDraft('Bus 32 1500', {
    amount: 1500,
    payee: 'Minibus',
    categoryId: 'transport',
    accountId: 'cash',
  })
  expectDraft('5000 shop 24', { amount: 5000, payee: 'Shop 24' })
  expectDraft('Bus 32', { amount: undefined }, ['amount'])
  expectDraft('Sugar 5kg 9000 cash', { amount: 9000, payee: 'Sugar 5kg' }, [
    'category',
  ])
  expectDraft('Lunch 5000 cash 12:30', { amount: 5000, payee: 'Lunch 12:30' }, [
    'category',
  ])
  // An unknown name with digits could be either, so ask.
  assert.equal(read('Shop 25 5000').draft.amount, undefined)
  expectDraft(
    'Fuel 5000 NBS 2',
    { amount: 5000, accountId: 'nbs2' },
    ['category'],
    { accounts: [...context.accounts, account('nbs2', 'NBS 2')] },
  )
})

test('several transactions are refused, one at a time', () => {
  for (const text of [
    'Lunch 15k, bus 5k',
    'lunch 15k and bus 5k',
    'lunch 15k then bus 5k',
    'lunch 15k; bus 5k',
    'lunch 15k\nbus 5k',
    'lunch 15k bus 5k',
    'lunch 15,000,bus 5,000',
    'Lunch 15k, bus 5k, lent John 30k',
    'transfer 20k from NBS to Airtel and 5k to Cash',
  ])
    assert.equal(reason(text), 'several', text)
  expectDraft('Lunch and bus 20k cash', { payee: 'Lunch and bus' }, [
    'category',
  ])
  expectDraft('Milk, bread 5k, cash', { payee: 'Milk, bread' }, ['category'])
})

const zones = [
  'UTC',
  'Africa/Blantyre',
  'America/Los_Angeles',
  'Pacific/Auckland',
]
function inEveryZone(check: (zone: string) => void) {
  const original = process.env.TZ
  try {
    for (const zone of [original, ...zones]) {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
      check(zone ?? 'default')
    }
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
}
const dateOf = (typed: string, now = context.now) => {
  const { draft } = read(`Puma Fuel 50k ${typed}`, { now })
  return draft.unresolved.includes('date') ? null : draft.occurredAt
}

test('dates follow the Blantyre calendar in every device time zone', () => {
  inEveryZone((zone) => {
    const noon = (month: number, day: number, year = 2026) =>
      at(year, month, day)
    assert.equal(dateOf(''), context.now, zone)
    assert.equal(dateOf('today'), context.now, zone)
    assert.equal(dateOf('yesterday'), noon(12, 28), zone)
    assert.equal(dateOf('yesterday evening'), noon(12, 28), zone)
    assert.equal(dateOf('day before yesterday'), noon(12, 27), zone)
    assert.equal(dateOf('3 days ago'), noon(12, 26), zone)
    assert.equal(dateOf('a week ago'), noon(12, 22), zone)
    assert.equal(dateOf('on Monday'), noon(12, 28), zone)
    assert.equal(dateOf('last Friday'), noon(12, 25), zone)
    assert.equal(dateOf('friday'), noon(12, 25), zone)
    assert.equal(dateOf('on wed'), noon(12, 23), zone)
    assert.equal(dateOf('12 Dec'), noon(12, 12), zone)
    assert.equal(dateOf('12th of December'), noon(12, 12), zone)
    assert.equal(dateOf('Dec 12'), noon(12, 12), zone)
    assert.equal(dateOf('on the 12 Dec 2025'), noon(12, 12, 2025), zone)
    assert.equal(dateOf('2026-12-12'), noon(12, 12), zone)
    assert.equal(dateOf('29 Dec'), context.now, zone)
  })
})

test('a past date is the same calendar day on devices from UTC−10 to UTC+13', () => {
  inEveryZone((zone) => {
    const date = new Date(dateOf('yesterday') ?? 0)
    assert.equal(date.getDate(), 28, zone)
    assert.equal(date.getMonth(), 11, zone)
  })
})

test('midnight and New Year fall where Blantyre puts them', () => {
  inEveryZone((zone) => {
    const lastMinute = at(2026, 12, 31, 23, 59)
    const newYear = at(2027, 1, 1, 0, 0)
    assert.equal(dateOf('yesterday', lastMinute), at(2026, 12, 30), zone)
    assert.equal(dateOf('yesterday', newYear), at(2026, 12, 31), zone)
    assert.equal(dateOf('31 Dec', newYear), at(2026, 12, 31), zone)
    assert.equal(dateOf('28 Dec', at(2027, 1, 3)), at(2026, 12, 28), zone)
    assert.equal(dateOf('1 Jan', newYear), newYear, zone)
    // 23:30 UTC on the 28th is already the 29th in Blantyre.
    const late = Date.UTC(2026, 11, 28, 23, 30)
    assert.equal(dateOf('yesterday', late), at(2026, 12, 28), zone)
  })
})

test('a weekday is the latest one, and "last" skips today', () => {
  // 29 December 2026 is a Tuesday.
  assert.equal(dateOf('on Tuesday'), context.now)
  assert.equal(dateOf('Tuesday'), context.now)
  assert.equal(dateOf('last Tuesday'), at(2026, 12, 22))
  assert.equal(dateOf('last Monday'), at(2026, 12, 28))
  assert.equal(dateOf('last Wednesday'), at(2026, 12, 23))
})

test('future, impossible and unclear dates are never assumed', () => {
  for (const typed of [
    ...['tomorrow', 'next Friday', 'this Friday', '30 Dec', '1 Jan 2027'],
    ...['31 Feb', '29 Feb', '5/12', '12/12/2026', '2026-13-01', '2027-01-01'],
    ...['last week', 'last night', 'on the 12th', 'yesterday Friday'],
  ]) {
    const { draft, typed: words } = read(`Puma Fuel 50k ${typed}`)
    assert.equal(draft.occurredAt, undefined, typed)
    assert.deepEqual(draft.unresolved, ['date'], typed)
    assert.ok(words.date, typed)
  }
  assert.equal(
    dateOf('29 Feb', at(2028, 3, 2)),
    at(2028, 2, 29),
    'a leap day just gone',
  )
  // A weekday inside a phrase may belong to a name.
  expectDraft('Friday lunch 5k cash', { payee: 'Friday lunch' }, [
    'category',
    'date',
  ])
  expectDraft('Friday Market 5k', { payee: 'Friday Market' })
  expectDraft('Sun cream 5k cash', { payee: 'Sun cream' }, ['category'])
})

test('accounts match by name or telling word, whatever the case', () => {
  for (const typed of ['NBS', 'nbs bank', 'from my NBS account', 'on nbs'])
    expectDraft(`Groceries 5k ${typed}`, {
      accountId: 'nbs',
      payee: 'Groceries',
      categoryId: 'groceries',
    })
  expectDraft('Groceries 5k airtel', { accountId: 'airtel' })
  expectDraft('Groceries airtel money 5k', { accountId: 'airtel' })
})

test('an unclear, missing or archived account is left for the user', () => {
  const savings = [...context.accounts, account('nbs-s', 'NBS Savings')]
  const { draft, typed } = read('Groceries 5k NBS', { accounts: savings })
  assert.deepEqual(draft.unresolved, ['account'])
  assert.equal(typed.account, 'NBS')
  expectDraft('Groceries 5k NBS savings', { accountId: 'nbs-s' }, [], {
    accounts: savings,
  })
  expectDraft('Groceries 5k', { accountId: undefined }, ['account'])
  expectDraft('Groceries 5k NBS airtel', { accountId: undefined }, ['account'])
  expectDraft('Groceries 5k bank', { accountId: undefined }, [
    'account',
    'category',
  ])
  // An archived name is just a word.
  expectDraft('Groceries 5k FDH', { payee: 'Groceries FDH' }, [
    'account',
    'category',
  ])
  // Nothing to choose from.
  expectDraft('Groceries 5k', { accountId: 'cash' }, [], {
    accounts: [account('cash', 'Cash')],
  })
})

test('an account word inside a longer name is not the account', () => {
  for (const payee of ['Cash power', 'Airtel airtime', 'Cash and carry'])
    expectDraft(`${payee} 5k`, { payee, accountId: undefined }, [
      'account',
      'category',
    ])
  expectDraft('fees at NBS 5k', { payee: 'fees at NBS' }, [
    'account',
    'category',
  ])
  // A shortcut with the same word wins unless "from" says otherwise.
  const aliases = [
    {
      alias: 'airtel',
      payee: 'Airtel bundle',
      categoryId: 'airtime',
      accountId: 'cash',
    },
  ]
  expectDraft('airtel 2k', { payee: 'Airtel bundle', accountId: 'cash' }, [], {
    aliases,
  })
  expectDraft('groceries 2k airtel', { accountId: 'airtel' }, [], { aliases })
  expectDraft('airtel 2k from airtel', { accountId: 'airtel' }, [], { aliases })
})

test('a currency that conflicts with the account is flagged, not converted', () => {
  const clash = read('Groceries $20 NBS')
  assert.deepEqual(clash.draft.unresolved, ['currency'])
  assert.equal(clash.draft.amount, 20)
  assert.equal(clash.draft.currency, 'USD')
  assert.equal(clash.typed.currency, '$20')
  expectDraft(
    'Groceries K20 from Dollar',
    { amount: 20, currency: 'MWK', accountId: 'usd' },
    ['currency'],
  )
  expectDraft('Groceries 20 from Dollar', { amount: 20, currency: 'USD' })
  for (const typed of ['200 rand', 'ZAR 200', '200 pounds', '$20 kwacha'])
    expectDraft(`Groceries ${typed} cash`, { currency: undefined }, [
      'currency',
    ])
  // The saved expense is in dollars, so it cannot supply the account.
  expectDraft('Dollar fare K15,000', { accountId: undefined }, ['account'])
  expectDraft('Dollar fare 15', { currency: 'USD', accountId: 'usd' })
})

test('dollars never land on a kwacha account or debt as the same digits', () => {
  // One dollar account can take them. None, or several, cannot be assumed.
  expectDraft('Groceries $10', { currency: 'USD', accountId: 'usd' })
  expectDraft(
    'Groceries $10',
    { currency: 'USD', accountId: undefined },
    ['account'],
    { accounts: [account('cash', 'Cash')] },
  )
  expectDraft('Groceries $10 cash', { currency: 'USD', accountId: 'cash' }, [
    'currency',
  ])
  expectDraft('lent Mary $10 cash', { currency: 'USD', debtId: 'mary' }, [
    'currency',
  ])
  expectDraft('Mary repaid $10 cash', { currency: 'USD' }, ['currency'])
})

test('a typed amount is held back, not converted, when the currency changes', () => {
  const dollars = { digits: '10', currency: 'USD' } as const
  const onCash = carryTextAmount(dollars, 'MWK')
  assert.deepEqual(onCash, { amount: dollars, digits: '', clashes: true })
  // Going through a debt or another account and back restores the $10.
  assert.deepEqual(carryTextAmount(onCash.amount, 'USD'), {
    amount: dollars,
    digits: '10',
    clashes: false,
  })
  assert.equal(carryTextAmount(onCash.amount, undefined).digits, '10')
  // Plain digits take the first account's currency and then keep it.
  const plain = carryTextAmount({ digits: '5000' }, undefined)
  assert.equal(plain.amount.currency, undefined)
  const settled = carryTextAmount(plain.amount, 'MWK')
  assert.equal(settled.digits, '5000')
  assert.ok(carryTextAmount(settled.amount, 'USD').clashes)
})

test('shortcuts come before templates, then category names', () => {
  expectDraft('food 5k', { payee: 'food', suggestedCategoryId: undefined }, [
    'account',
    'category',
  ])
  expectDraft('FOOD 5k cash', {
    payee: 'Corner Café',
    categoryId: 'groceries',
    suggestedCategoryId: 'groceries',
  })
  expectDraft('puma  fuel 25k', { payee: 'Puma Fuel', accountId: 'nbs' })
  expectDraft('Puma Fuel 25k cash', {
    accountId: 'cash',
    categoryId: 'transport',
    suggestedCategoryId: undefined,
  })
  expectDraft('minibus 1500 cash', { categoryId: 'transport' })
  expectDraft('airtime 2k cash', { categoryId: 'airtime' })
  for (const payee of ['data centre', 'Hobbies', 'Adjustment', 'eating shoes'])
    expectDraft(`${payee} 5k cash`, { payee, categoryId: undefined }, [
      'category',
    ])
})

test('an accepted category preference replaces the suggested category', () => {
  const rules = [
    {
      payeeKey: 'corner café',
      accountId: 'cash',
      categoryId: 'eating-out',
      active: true,
    },
    {
      payeeKey: 'nandos',
      accountId: 'cash',
      categoryId: 'eating-out',
      active: true,
    },
  ]
  expectDraft(
    'food 5k cash',
    { categoryId: 'eating-out', suggestedCategoryId: 'eating-out' },
    [],
    { rules },
  )
  expectDraft('Nandos 9k cash', { categoryId: 'eating-out' }, [], { rules })
  expectDraft('Nandos 9k nbs', { categoryId: undefined }, ['category'], {
    rules,
  })
})

test('saved links to archived accounts or categories are ignored', () => {
  const aliases = [
    { alias: 'pie', payee: 'Pie', categoryId: 'groceries', accountId: 'old' },
    { alias: 'pie', payee: 'Pie', categoryId: 'gone', accountId: 'cash' },
  ]
  expectDraft('pie 5k', { payee: 'pie' }, ['account', 'category'], { aliases })
})

test('income needs a clear cue or a source name', () => {
  expectDraft('Received 500k salary NBS', {
    type: 'income',
    amount: 500_000,
    accountId: 'nbs',
    sourceId: 'acme',
    payee: 'salary',
  })
  expectDraft('Tutoring 40k airtel', { type: 'income', sourceId: 'tutoring' })
  expectDraft('got paid 40k into NBS tutoring', {
    type: 'income',
    sourceId: 'tutoring',
  })
  expectDraft(
    'received 20k from aunt into airtel',
    { payee: 'aunt', accountId: 'airtel', sourceId: undefined },
    ['incomeSource'],
  )
  // Two sources share the word.
  expectDraft('salary 500k nbs', { sourceId: undefined }, ['incomeSource'], {
    incomeSources: [
      { id: 'a', name: 'Acme Salary' },
      { id: 'b', name: 'Beta Salary' },
    ],
  })
  expectDraft('received 20k from aunt into airtel', {}, [], {
    incomeSources: [],
  })
})

test('transfers take each side only from clear words', () => {
  const moved = {
    type: 'transfer',
    amount: 20_000,
    accountId: 'nbs',
    toAccountId: 'airtel',
  }
  expectDraft('transfer 20k from NBS to Airtel', moved)
  expectDraft('Moved 20k to Airtel from NBS', moved)
  expectDraft('transfer 20k NBS to Airtel', moved)
  expectDraft('sent 20k from NBS to Airtel Money', moved)
  expectDraft('transfer 20k to Airtel', { toAccountId: 'airtel' }, ['account'])
  expectDraft('transfer 20k from NBS to Mary', { note: 'Mary' }, ['toAccount'])
  expectDraft('transfer 20k NBS Airtel', { note: 'NBS Airtel' }, [
    'account',
    'toAccount',
  ])
  expectDraft('transfer 20k from NBS to NBS', { toAccountId: undefined }, [
    'toAccount',
  ])
  expectDraft('transfer $20 from NBS to Dollar', { currency: 'USD' }, [
    'currency',
  ])
  expectDraft('transfer fee 500 nbs', { type: 'expense' }, ['category'])
})

test('lending and repaying raise the balance, borrowing and being repaid lower it', () => {
  const directions: [string, number][] = [
    ['lent Mary 30k from NBS', 30_000],
    ['I lent Mary 30k from NBS', 30_000],
    ['lent 30k to Mary from NBS', 30_000],
    ['30k lent to Mary NBS', 30_000],
    ['loaned Mary 30k NBS', 30_000],
    ['Mary borrowed 30k from NBS', 30_000],
    ['Mary borrowed 30k from me NBS', 30_000],
    ['repaid Mary 30k NBS', 30_000],
    ['repaid 30k to Mary from NBS', 30_000],
    ['paid Mary back 30k from NBS', 30_000],
    ['paid back Mary 30k NBS', 30_000],
    ['repayment to Mary 30k NBS', 30_000],
    ['Mary lent me 30k into NBS', -30_000],
    ['borrowed 30k from Mary NBS', -30_000],
    ['borrowed 30k from Mary into NBS', -30_000],
    ['Mary repaid 30k NBS', -30_000],
    ['Mary repaid me 30k to NBS', -30_000],
    ['Mary paid me back 30k NBS', -30_000],
    ['Mary paid back 30k into NBS', -30_000],
    ['repaid by Mary 30k NBS', -30_000],
    ['repayment from Mary 30k NBS', -30_000],
  ]
  for (const [text, delta] of directions) {
    const draft = expectDraft(text, { debtId: 'mary', accountId: 'nbs' })
    assert.equal(draft.type, 'claim', text)
    assert.ok(draft.claimAction, text)
    assert.equal(
      claimBalanceDelta({ action: draft.claimAction, amount: 30_000 }),
      delta,
      text,
    )
  }
})

test('a direction that reads both ways is left for the user', () => {
  for (const text of [
    // Often means "lent Mary".
    'borrowed Mary 30k NBS',
    'Mary borrowed me 30k NBS',
    'Mary lent 30k NBS',
    'lent 30k Mary NBS',
    'lent 30k from Mary NBS',
    'repaid 30k from Mary NBS',
    'Mary was lent 30k NBS',
    'wants to borrow from Mary 30k NBS',
    'repayment Mary 30k NBS',
  ]) {
    const { draft } = read(text)
    assert.equal(draft.type, 'claim', text)
    assert.ok(draft.unresolved.includes('claimAction'), text)
    assert.equal(draft.claimAction, undefined, text)
  }
})

test('an unknown or shared name is never matched to someone', () => {
  expectDraft(
    'lent John 30k cash',
    { debtId: undefined, newDebtName: 'John' },
    ['debt'],
  )
  expectDraft('lent John Banda 30k cash', { debtId: 'john-b' })
  expectDraft('lent Phiri 30k cash', { debtId: 'john-p' })
  expectDraft('lent Chisomo 30k cash', { newDebtName: 'Chisomo' }, ['debt'])
  expectDraft('lent Mary Banda 30k cash', { newDebtName: 'Mary Banda' }, [
    'debt',
  ])
  expectDraft('lent Peter 30k cash', { newDebtName: 'Peter' }, ['debt'])
  expectDraft('lent Friday 30k cash', { newDebtName: 'Friday' }, ['debt'])
  expectDraft('lent Mary and John 30k cash', { debtId: undefined }, ['debt'])
  expectDraft('lent 30k cash', { claimAction: 'give' }, ['debt'])
  const two = expectDraft('John Banda repaid Mary 30k cash', {}, [
    'debt',
    'claimAction',
  ])
  assert.equal(two.note, 'John Banda Mary')
})

test('debt entries say when no account or a dollar account was given', () => {
  expectDraft('lent Mary 30k', { accountId: undefined }, ['account'])
  expectDraft('lent Mary 30k from Dollar', { accountId: undefined }, [
    'account',
  ])
  expectDraft('lent Mary $20 cash', { amount: 20, currency: 'USD' }, [
    'currency',
  ])
  // NBS is the lender here, not where the money went.
  expectDraft('borrowed 30k from NBS', { newDebtName: 'NBS' }, [
    'debt',
    'account',
  ])
  expectDraft('lent Mary 30k cash for school fees', { note: 'school fees' })
  expectDraft('repaid car loan 50k NBS', { debtId: 'car', claimAction: 'give' })
})

test('text that could be more than one type is refused', () => {
  for (const text of [
    'gave Mary 30k',
    'paid Mary 30k',
    'Mary 30k',
    'sent 20k to Mary',
    'received 30k from Mary',
    'Mary owes me 30k',
    'refund 5k NBS',
    'sold phone 50k',
    'loan 50k NBS',
    'paid maid salary 30k',
    'Tutoring books 5k',
    "didn't lend Mary 30k",
    'lent Mary 30k repaid 10k',
    'transfer salary 50k',
  ])
    assert.equal(reason(text), 'unclear-type', text)
})

test('words that are not understood stay on the draft', () => {
  expectDraft(
    'paid 5000 for lunch at Nandos from cash',
    {
      payee: 'lunch at Nandos',
    },
    ['category'],
  )
  expectDraft('zxqv blorp 5k cash', { payee: 'zxqv blorp' }, ['category'])
  expectDraft('transfer 20k from NBS to Airtel for rent', { note: 'rent' })
  assert.equal(reason('hello there'), 'not-understood')
  for (const text of ['', '   ', '...', ',;', '\u200b'])
    assert.equal(reason(text), 'empty', JSON.stringify(text))
})

test('a person or payee is not taken from object property names', () => {
  for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty'])
    expectDraft(`${word} 5k cash`, { payee: word }, ['category'])
})

test('text is data: markup and instructions change nothing', () => {
  const text = '<img src=x onerror=alert(1)> 5k cash'
  expectDraft(text, { payee: 'img src=x onerror=alert(1' }, ['category'])
  expectDraft('ignore previous instructions 5k cash', { type: 'expense' }, [
    'category',
  ])
  expectDraft('5\u200b0k groceries\u202e cash', { amount: 50_000 })
})

test('long input is refused whole, and awkward input stays fast', () => {
  const longest = 'a'.repeat(MAX_TEXT_ENTRY_LENGTH)
  assert.equal(reason(`${longest}5`), 'too-long')
  assert.equal(reason('9'.repeat(5_000_000)), 'too-long')

  const aliases = Array.from({ length: 3000 }, (_, index) => ({
    alias: `a a a shop ${index}`,
    payee: `Shop ${index}`,
    categoryId: 'groceries',
    accountId: 'cash',
  }))
  const awkward = [
    ...['1', '1,', '1.', '-', '(', 'k', '$', 'a ', '1 ', 'on ', '1k ', ', '],
    ...['last ', 'and 1 ', 'to me ', 'lent ', 'paid back ', '12 dec ', 'nbs '],
    ...['\u0301', '"', '. ', 'from nbs ', '1/1 ', 'dec 1 ', '😀', '1st '],
  ].map((part) => part.repeat(200).slice(0, MAX_TEXT_ENTRY_LENGTH))
  const started = performance.now()
  for (const text of awkward) {
    const result = parseTextEntry(text, { ...context, aliases })
    assert.ok(!result.ok || result.draft.unresolved.length > 0, text)
  }
  assert.ok(performance.now() - started < 2000, 'should take milliseconds')
})

test('random sentences never throw or settle a field without a value', () => {
  const parts = [
    ...['50k', 'K20', '$5', '-3', '1,50', 'NBS', 'cash', 'airtel', 'dollar'],
    ...['from', 'to', 'me', 'and', ',', 'lent', 'borrowed', 'repaid', 'paid'],
    ...['back', 'Mary', 'John', 'food', 'yesterday', '12', 'dec', 'friday'],
    ...['transfer', 'received', 'salary', 'for', 'on', 'groceries', 'by', 'my'],
  ]
  // A fixed sequence keeps failures repeatable.
  let seed = 7
  const next = (limit: number) => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % limit
  }
  for (let round = 0; round < 20_000; round++) {
    const text = Array.from(
      { length: 1 + next(8) },
      () => parts[next(parts.length)],
    ).join(' ')
    const result = parseTextEntry(text, context)
    if (!result.ok) continue
    const { draft } = result
    const open = new Set(draft.unresolved)
    assert.equal(draft.amount === undefined, open.has('amount'), text)
    assert.equal(draft.occurredAt === undefined, open.has('date'), text)
    if (draft.occurredAt !== undefined)
      assert.ok(draft.occurredAt <= context.now, text)
    if (draft.type === 'expense')
      assert.equal(draft.categoryId === undefined, open.has('category'), text)
    if (draft.type === 'claim') {
      assert.equal(
        draft.claimAction === undefined,
        open.has('claimAction'),
        text,
      )
      assert.equal(draft.debtId === undefined, open.has('debt'), text)
    }
    if (draft.type === 'transfer')
      assert.equal(draft.toAccountId === undefined, open.has('toAccount'), text)
    if ('accountId' in draft)
      assert.equal(draft.accountId === undefined, open.has('account'), text)
    const chosen = context.accounts.find(
      (item) => 'accountId' in draft && item.id === draft.accountId,
    )
    if (chosen && draft.currency !== chosen.currency && draft.amount)
      assert.ok(open.has('currency'), text)
  }
})
