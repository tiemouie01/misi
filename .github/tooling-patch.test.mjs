import assert from 'node:assert/strict'
import test from 'node:test'
import { isToolingPatch } from './tooling-patch.mjs'

function entry(name, version, hash) {
  return `  ${name}@${version}:
    resolution: {integrity: sha512-${hash.repeat(86)}==}
  ${name}@${version}: {}
      ${name}: ${version}
`
}

const base = entry('minimatch', '3.1.5', 'a')
const patch = entry('minimatch', '3.1.6', 'b')

test('allows a single patch or group of tooling patches', () => {
  assert.ok(isToolingPatch(base, patch))
  assert.ok(
    isToolingPatch(
      base + entry('launch-editor', '2.14.1', 'c'),
      patch + entry('launch-editor', '2.14.2', 'd'),
    ),
  )
})

test('rejects minor, major, downgrade, prerelease and unchanged versions', () => {
  for (const v of ['3.2.6', '4.1.6', '3.1.4', '3.1.7-beta', '3.1.5']) {
    assert.equal(isToolingPatch(base, entry('minimatch', v, 'b')), false)
  }
})

test('rejects mixed changes, unrelated hashes and extra lines', () => {
  const runtime = entry('better-auth', '1.6.25', 'x')
  assert.equal(
    isToolingPatch(base + runtime, patch + entry('better-auth', '1.6.26', 'y')),
    false,
  )
  assert.equal(
    isToolingPatch(base + runtime, patch + entry('better-auth', '1.6.25', 'y')),
    false,
  )
  assert.equal(isToolingPatch(base, patch + 'extra'), false)
  assert.equal(isToolingPatch(base, base), false)
})
