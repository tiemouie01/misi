import type { Debt } from '#/lib/app-data'

export function mapDebt(debt: {
  _id: string
  name: string
  openingBalance: number
  balance: number
  archivedAt?: number
}): Debt {
  return {
    id: debt._id,
    name: debt.name,
    openingBalance: debt.openingBalance,
    balance: debt.balance,
    archived: debt.archivedAt !== undefined,
  }
}
