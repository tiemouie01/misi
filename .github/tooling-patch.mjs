// Only pnpm package keys, matching sha512 integrity lines and exact dependency
// references may change. Reject new dependencies, peer churn and manifest edits.
const allowed = new Set([
  'brace-expansion',
  'launch-editor',
  'minimatch',
  'postcss-selector-parser',
])
const version =
  /^(  [a-z-]+@|      [a-z-]+: )([1-9]\d*\.\d+\.)(\d+)(:|: \{\})?$/
const integrity = /^    resolution: \{integrity: sha512-[A-Za-z0-9+/]{86}==\}$/

export function isToolingPatch(base, candidate) {
  const before = base.split('\n')
  const after = candidate.split('\n')
  if (before.length !== after.length) return false
  const packages = new Set()
  const updates = new Set()
  for (let index = 0; index < before.length; index++) {
    const line = before[index]
    const next = after[index]
    if (line === next) continue
    const old = version.exec(line)
    const bump = version.exec(next)
    if (
      !old ||
      !bump ||
      old[1] !== bump[1] ||
      old[2] !== bump[2] ||
      old[4] !== bump[4] ||
      Number(old[3]) >= Number(bump[3])
    )
      return false
    const name = old[1].trim().slice(0, -1)
    if (!allowed.has(name)) return false
    const key = name + '@' + old[2] + old[3] + '->' + bump[3]
    updates.add(key)
    if (
      old[4] &&
      before[index + 1] !== after[index + 1] &&
      integrity.test(before[index + 1]) &&
      integrity.test(after[index + 1])
    ) {
      packages.add(key)
      // Skip only this package's integrity line.
      index++
    }
  }
  return packages.size > 0 && packages.size === updates.size
}
