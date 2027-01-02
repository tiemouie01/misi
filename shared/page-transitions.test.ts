import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  isAppPathname,
  normalizePathname,
  resolvePageTransitionTypes,
} from './page-transitions.ts'

test('normalizePathname strips trailing slashes while preserving root', () => {
  assert.equal(normalizePathname('/'), '/')
  assert.equal(normalizePathname('///'), '/')
  assert.equal(normalizePathname('/app/'), '/app')
  assert.equal(normalizePathname('/app/debts/'), '/app/debts')
})

test('isAppPathname matches /app and nested app routes only', () => {
  assert.equal(isAppPathname('/app'), true)
  assert.equal(isAppPathname('/app/'), true)
  assert.equal(isAppPathname('/app/budget'), true)
  assert.equal(isAppPathname('/app/debts/123'), true)
  assert.equal(isAppPathname('/'), false)
  assert.equal(isAppPathname('/login'), false)
  assert.equal(isAppPathname('/onboarding'), false)
  assert.equal(isAppPathname('/apple'), false)
})

test('skips view transitions for initial loads, same-path updates, and reduced motion', () => {
  assert.equal(
    resolvePageTransitionTypes({
      fromPathname: undefined,
      toPathname: '/app',
      pathChanged: true,
    }),
    false,
  )
  assert.equal(
    resolvePageTransitionTypes({
      fromPathname: '/app/budget',
      toPathname: '/app/budget',
      pathChanged: false,
    }),
    false,
  )
  assert.equal(
    resolvePageTransitionTypes({
      fromPathname: '/app/',
      toPathname: '/app',
      pathChanged: true,
    }),
    false,
  )
  assert.equal(
    resolvePageTransitionTypes({
      fromPathname: '/app',
      toPathname: '/app/budget',
      pathChanged: true,
      prefersReducedMotion: true,
    }),
    false,
  )
})

test('classifies primary app tab switches with forward and backward direction', () => {
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app',
      toPathname: '/app/budget',
      pathChanged: true,
    }),
    ['app-tab', 'app-tab-forward'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app/categories',
      toPathname: '/app/debts',
      pathChanged: true,
    }),
    ['app-tab', 'app-tab-backward'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app/settings',
      toPathname: '/app/',
      pathChanged: true,
    }),
    ['app-tab', 'app-tab-backward'],
  )
})

test('classifies nested debt detail navigation as push and pop', () => {
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app/debts',
      toPathname: '/app/debts/debt_123',
      pathChanged: true,
    }),
    ['app-push'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app',
      toPathname: '/app/debts/debt_123',
      pathChanged: true,
    }),
    ['app-push'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app/debts/debt_123',
      toPathname: '/app/debts',
      pathChanged: true,
    }),
    ['app-pop'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/app/debts/debt_123',
      toPathname: '/app/debts/debt_456',
      pathChanged: true,
    }),
    ['app-tab'],
  )
})

test('classifies cross-boundary top-level navigations as page-fade', () => {
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/',
      toPathname: '/login',
      pathChanged: true,
    }),
    ['page-fade'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/login',
      toPathname: '/app',
      pathChanged: true,
    }),
    ['page-fade'],
  )
  assert.deepEqual(
    resolvePageTransitionTypes({
      fromPathname: '/onboarding',
      toPathname: '/app',
      pathChanged: true,
    }),
    ['page-fade'],
  )
})
