import assert from 'node:assert/strict'
import { test } from 'node:test'

import { getCyclePeriod } from './cycle-period.ts'
import {
  cycleDateFormat,
  greetingDateFormat,
  transactionDayLabel,
} from './dashboard-dates.ts'

test('pay month and next payday use Blantyre midnight even on UTC servers', () => {
  const cycle = getCyclePeriod(Date.UTC(2026, 11, 20), 1)
  assert.equal(cycleDateFormat.format(cycle.startsAt), '1 Dec')
  assert.equal(cycleDateFormat.format(cycle.endsAt), '31 Dec')
  assert.equal(cycleDateFormat.format(cycle.endsAt + 1), '1 Jan')
})

test('dashboard heading and feed agree across Blantyre midnight at New Year', () => {
  const midnight = Date.UTC(2026, 11, 31, 22)
  assert.equal(greetingDateFormat.format(midnight), 'Friday 1 January')
  assert.equal(transactionDayLabel(midnight, midnight + 1000), 'Today')
  assert.equal(transactionDayLabel(midnight - 1, midnight), 'Yesterday')
  assert.equal(
    transactionDayLabel(midnight - 86_400_001, midnight),
    'Wed 30 Dec 2026',
  )
  assert.equal(
    transactionDayLabel(midnight, midnight + 2 * 86_400_000),
    'Fri 1 Jan',
  )
})
