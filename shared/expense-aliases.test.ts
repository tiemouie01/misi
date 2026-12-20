import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  expenseTargetKey,
  matchingAliases,
  normalizeAlias,
} from './expense-aliases.ts'

test('shortcut lookup normalizes case and spacing and keeps every exact match', () => {
  const aliases = [
    { alias: 'bus fare', payee: 'Minibus' },
    { alias: 'bus fare', payee: 'Coach' },
    { alias: 'bus fare home', payee: 'Shuttle' },
  ]
  assert.equal(normalizeAlias('   BUS   Fare '), 'bus fare')
  assert.deepEqual(matchingAliases(aliases, ' Bus  FARE '), aliases.slice(0, 2))
  assert.deepEqual(matchingAliases(aliases, 'BUS'), aliases)
  assert.deepEqual(matchingAliases(aliases, 'Taxi'), [])
})
test('duplicate targets ignore payee formatting but distinguish accounts and categories', () => {
  const item = { payee: 'Fuel Stop', accountId: 'cash', categoryId: 'car' }
  assert.equal(
    expenseTargetKey(item),
    expenseTargetKey({ ...item, payee: ' fuel   STOP ' }),
  )
  assert.notEqual(
    expenseTargetKey(item),
    expenseTargetKey({ ...item, accountId: 'bank' }),
  )
  assert.notEqual(
    expenseTargetKey(item),
    expenseTargetKey({ ...item, categoryId: 'work' }),
  )
})
