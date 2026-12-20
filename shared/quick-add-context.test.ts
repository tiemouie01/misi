import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contextualTemplates } from './quick-add-context.ts'
import { correctedTarget, nextCorrectionCount } from './expense-rules.ts'
import { expenseTemplatesFromLogs } from './one-tap-recents.ts'
import type { OneTapRecentLog } from './one-tap-recents.ts'

const at = (day: number, hour: number) => Date.UTC(2026, 10, day, hour - 2)
const expense = (payee: string, day: number, hour: number) => ({
  payee,
  accountId: 'cash',
  categoryId: 'travel',
  type: 'expense',
  amount: 1500,
  occurredAt: at(day, hour),
})
const rank = (logs: OneTapRecentLog[], now: number, payday = 20) =>
  contextualTemplates(
    expenseTemplatesFromLogs(logs, new Map([['cash', 'MWK']])),
    now,
    payday,
  )?.map((item) => item.payee)

test('weekly replay cools down the logged commute and restores it in the evening', () => {
  const logs: OneTapRecentLog[] = []
  for (let day = 1; day <= 7; day++) {
    if (day <= 3) assert.equal(rank(logs, at(day, 7)), undefined)
    else assert.equal(rank(logs, at(day, 7))?.[0], 'Minibus')
    logs.push(expense('Minibus', day, 7))
    if (day > 3) assert.equal(rank(logs, at(day, 7) + 60000)?.[0], 'Lunch')
    logs.push(expense('Lunch', day, 12))
    if (day > 3) assert.equal(rank(logs, at(day, 17))?.[0], 'Minibus')
    logs.push(expense('Minibus', day, 17))
  }
})
test('weekday and hour break frequency ties, including local midnight', () => {
  const logs = [1, 8, 15].flatMap((day) => [
    expense('Sunday', day, 0),
    expense('Monday', day + 1, 0),
    expense('Dinner', day, 18),
  ])
  assert.equal(rank(logs, at(22, 0))?.[0], 'Sunday')
  assert.equal(rank(logs, at(23, 0))?.[0], 'Monday')
  assert.equal(rank(logs, at(22, 18))?.[0], 'Dinner')
})
test('changing payday changes the cycle match for otherwise equal habits', () => {
  const logs = [1, 2, 3].flatMap((day) => [
    expense('Early', day, 10),
    expense('Later', day + 7, 10),
  ])
  assert.equal(rank(logs, at(34, 10), 28)?.[0], 'Early')
  assert.equal(rank(logs, at(34, 10), 14)?.[0], 'Later')
})
test('corrections require a consistent run and only accepted rules change matching targets', () => {
  const prev = { suggestedCategoryId: 'food', categoryId: 'travel', count: 2 }
  assert.equal(nextCorrectionCount(prev, 'food', 'travel'), 3)
  assert.equal(nextCorrectionCount(prev, 'food', 'food'), 0)
  assert.equal(nextCorrectionCount(prev, 'food', 'other'), 1)
  assert.equal(nextCorrectionCount(prev, 'other', 'travel'), 1)
  const target = { payee: ' BUS ', accountId: 'cash', categoryId: 'food' }
  const rule = {
    payeeKey: 'bus',
    accountId: 'cash',
    categoryId: 'travel',
    active: true,
  }
  assert.equal(correctedTarget(target, [rule]).categoryId, 'travel')
  assert.equal(correctedTarget(target, [{ ...rule, active: false }]), target)
  assert.equal(
    correctedTarget(target, [{ ...rule, accountId: 'bank' }]),
    target,
  )
  assert.equal(correctedTarget(target, []).categoryId, 'food')
})
