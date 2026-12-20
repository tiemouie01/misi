export const MAX_ALIAS_LENGTH = 60

export type ExpenseTarget = {
  payee: string
  categoryId: string
  accountId: string
}

export function normalizeAlias(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function expenseTargetKey(target: ExpenseTarget) {
  return JSON.stringify([
    normalizeAlias(target.payee),
    target.categoryId,
    target.accountId,
  ])
}

export function matchingAliases<T extends { alias: string }>(
  aliases: readonly T[],
  input: string,
) {
  const query = normalizeAlias(input)
  if (!query) return aliases
  const exact = aliases.filter((item) => item.alias === query)
  return exact.length
    ? exact
    : aliases.filter((item) => item.alias.startsWith(query))
}
