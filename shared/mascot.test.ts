import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canRest, unit } from '../src/components/mascot/motion.ts'

test('short rest times still allow the action to finish', () => {
  for (const mood of ['dip', 'swell', 'boing', 'proud'] as const) {
    assert.equal(canRest(mood, 0.1, 0, 0), false)
    assert.equal(canRest(mood, 2, 0, 0), true)
  }
  assert.equal(canRest('idle', 2, 0.5, 0), false)
  assert.equal(canRest('idle', 2, 0, -0.3), false)
})
test('invalid levels cannot poison the animation loop', () => {
  assert.equal(unit(NaN), 1)
  assert.equal(unit(Infinity), 1)
  assert.equal(unit(-1), 0)
  assert.equal(unit(0.3), 0.3)
  assert.equal(unit(2), 1)
})
