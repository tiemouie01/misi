import { ConvexError } from 'convex/values'
import { checkpointDebtOpeningBalance } from '../../shared/checkpoints'
import {
  computeDebtBalance,
  normalizeAdjustPolarity,
  normalizeClaimAction,
  normalizeDebtOpeningBalance,
  roundDebtMoney,
} from '../../shared/claim'
import { resolveCheckpointForRead } from './checkpoints'
import { toClaimMovement } from './core'

import type { AdjustPolarity, ClaimAction } from '../../shared/claim'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import type { ReadCtx } from './core'

export function validateDebtName(name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new ConvexError('Every debt needs a name')
  return trimmed
}

/** Active debt names are unique per user (case-insensitive). */
export async function assertUniqueDebtName(
  ctx: ReadCtx,
  userId: string,
  name: string,
  excludeId?: Id<'debts'>,
) {
  const debts = await ctx.db
    .query('debts')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  const duplicate = debts.some(
    (debt) =>
      debt._id !== excludeId &&
      debt.archivedAt === undefined &&
      debt.name.toLowerCase() === name.toLowerCase(),
  )
  if (duplicate) {
    throw new ConvexError(`A debt named ${name} already exists`)
  }
}

export async function requireOwnedDebt(
  ctx: ReadCtx,
  userId: string,
  debtId: Id<'debts'>,
) {
  const debt = await ctx.db.get(debtId)
  if (!debt || debt.userId !== userId) {
    throw new Error('Debt not found')
  }
  return debt
}

export async function getClaimMovements(
  ctx: ReadCtx,
  userId: string,
  debtId: Id<'debts'>,
  since?: number,
) {
  const movements = await ctx.db
    .query('transactions')
    .withIndex('by_user_and_debt_and_time', (q) => {
      const scoped = q.eq('userId', userId).eq('debtId', debtId)
      return since === undefined ? scoped : scoped.gte('occurredAt', since)
    })
    .collect()
  return movements.filter((transaction) => transaction.type === 'claim')
}

/**
 * Ensures any legacy claim movements on `debt` are rewritten to canonical
 * signed actions/polarities before removing `debt.direction`.
 */
export async function normalizeLegacyDebtMovements(
  ctx: MutationCtx,
  userId: string,
  debt: Doc<'debts'>,
) {
  if (debt.direction === undefined) return
  const claims = await getClaimMovements(ctx, userId, debt._id)
  for (const claim of claims) {
    if (!claim.claimAction) continue
    const nextAction = normalizeClaimAction(claim.claimAction)
    const nextPolarity =
      nextAction === 'adjust'
        ? normalizeAdjustPolarity(claim.adjustPolarity, debt.direction)
        : undefined
    if (
      claim.claimAction !== nextAction ||
      claim.adjustPolarity !== nextPolarity
    ) {
      await ctx.db.patch(claim._id, {
        claimAction: nextAction,
        adjustPolarity: nextPolarity,
      })
    }
  }
}

/**
 * Same shape as computeSavingsBalance: resume from the checkpoint's signed
 * balance for this debt rather than replaying every claim ever made against it.
 * For pre-migration debts (still carrying `direction`), both the checkpoint
 * entry and movements are normalized on the fly so reads never drift.
 */
export async function computeDebtBalanceFromDb(
  ctx: ReadCtx,
  userId: string,
  debt: Doc<'debts'>,
  excludeTransactionId?: Id<'transactions'>,
  replacement?: {
    action: ClaimAction
    amount: number
    adjustPolarity?: AdjustPolarity
  },
  checkpoint?: Doc<'cycleCheckpoints'> | null,
) {
  const resolvedCheckpoint = await resolveCheckpointForRead(
    ctx,
    userId,
    excludeTransactionId,
    checkpoint,
  )
  const rawOpening = checkpointDebtOpeningBalance(
    resolvedCheckpoint?.debtRemaining ?? [],
    debt._id,
    debt.openingBalance,
  )
  const openingBalance = normalizeDebtOpeningBalance(rawOpening, debt.direction)
  const movements = (
    await getClaimMovements(ctx, userId, debt._id, resolvedCheckpoint?.asOf)
  ).map((movement) => toClaimMovement(movement, debt.direction))
  const balance = computeDebtBalance(
    openingBalance,
    movements,
    excludeTransactionId,
  )
  if (!replacement) return balance
  return roundDebtMoney(
    balance +
      computeDebtBalance(0, [
        {
          action: replacement.action,
          amount: replacement.amount,
          adjustPolarity: replacement.adjustPolarity,
        },
      ]),
  )
}

export async function presentDebt(
  ctx: ReadCtx,
  userId: string,
  debt: Doc<'debts'>,
  checkpoint?: Doc<'cycleCheckpoints'> | null,
) {
  const balance = await computeDebtBalanceFromDb(
    ctx,
    userId,
    debt,
    undefined,
    undefined,
    checkpoint,
  )
  return {
    _id: debt._id,
    name: debt.name,
    openingBalance: normalizeDebtOpeningBalance(
      debt.openingBalance,
      debt.direction,
    ),
    balance,
    archivedAt: debt.archivedAt,
    sortOrder: debt.sortOrder,
  }
}
