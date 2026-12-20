import { normalizeAlias } from './expense-aliases.ts'
import type { ExpenseTarget } from './expense-aliases.ts'

export const CORRECTIONS_REQUIRED = 3

export type CategoryRule = {
  payeeKey: string
  accountId: string
  categoryId: string
  active: boolean
}

export function correctedTarget<T extends ExpenseTarget>(
  target: T,
  rules: readonly CategoryRule[],
): T {
  const rule = rules.find(
    (item) =>
      item.active &&
      item.accountId === target.accountId &&
      item.payeeKey === normalizeAlias(target.payee),
  )
  return rule ? { ...target, categoryId: rule.categoryId } : target
}

export function nextCorrectionCount(
  previous: {
    count: number
    categoryId: string
    suggestedCategoryId: string
  } | null,
  suggested: string,
  chosen: string,
) {
  if (suggested === chosen) return 0
  if (
    previous?.suggestedCategoryId !== suggested ||
    previous.categoryId !== chosen
  )
    return 1
  return Math.min(CORRECTIONS_REQUIRED, previous.count + 1)
}
