import {
  normalizeAdjustPolarity,
  normalizeClaimAction,
} from '../../shared/claim'

import { transactionDayLabel } from '../../shared/dashboard-dates'

import type { Doc } from '../../convex/_generated/dataModel'
import type { QuickAddInitial, Txn } from '#/lib/app-data'

/** Maps a transaction document to the UI shape, labelled by day. */
export function toTxn(transaction: Doc<'transactions'>, now: number): Txn {
  return {
    id: transaction._id,
    type: transaction.type,
    amount: transaction.amount,
    fxRate: transaction.fxRate,
    payee: transaction.payee,
    categoryId: transaction.categoryId,
    accountId: transaction.accountId,
    toAccountId: transaction.toAccountId,
    direction: transaction.direction,
    walletId: transaction.walletId,
    sourceId: transaction.sourceId,
    items: transaction.items,
    note: transaction.note,
    excludeFromBudget: transaction.excludeFromBudget,
    occurredAt: transaction.occurredAt,
    day: transactionDayLabel(transaction.occurredAt, now),
    debtId: transaction.debtId,
    claimAction: transaction.claimAction
      ? normalizeClaimAction(transaction.claimAction)
      : undefined,
    adjustPolarity: transaction.adjustPolarity
      ? normalizeAdjustPolarity(transaction.adjustPolarity)
      : undefined,
    adjustment: transaction.adjustment ? true : undefined,
    autoSave: transaction.autoSave ? true : undefined,
  }
}

/** What the quick-add sheet opens with to edit an existing transaction. */
export function editInitialFromTxn(transaction: Txn): QuickAddInitial {
  return {
    transactionId: transaction.id,
    mode: transaction.type,
    amount: transaction.amount,
    fxRate: transaction.fxRate,
    categoryId: transaction.categoryId,
    accountId: transaction.accountId,
    toAccountId: transaction.toAccountId,
    payee: transaction.payee,
    sourceId: transaction.sourceId,
    items: transaction.items,
    note: transaction.note,
    occurredAt: transaction.occurredAt,
    excludeFromBudget: transaction.excludeFromBudget,
    autoSave: transaction.autoSave,
    fromSavings:
      transaction.walletId === 'savings' && transaction.type !== 'allocation',
    debtId: transaction.debtId,
    claimAction: transaction.claimAction
      ? normalizeClaimAction(transaction.claimAction)
      : undefined,
    adjustPolarity: transaction.adjustPolarity
      ? normalizeAdjustPolarity(transaction.adjustPolarity)
      : undefined,
  }
}
