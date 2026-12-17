import { v } from 'convex/values'

import {
  normalizeAdjustPolarity,
  normalizeClaimAction,
  normalizeDebtOpeningBalance,
  roundDebtMoney,
} from '../shared/claim'
import { internalMutation } from './_generated/server'
import { invalidateAllCheckpoints } from './model/checkpoints'
import { getClaimMovements } from './model/debts'

import type { Doc } from './_generated/dataModel'

/**
 * Idempotent one-time migration from one-way directional debts (`you_owe` /
 * `owed_to_you`) to signed running ledgers:
 * 1. Rewrites legacy claim actions (`lend`/`repay` -> `give`,
 *    `borrow`/`collect` -> `receive`) and adjust polarities using the debt's
 *    original direction.
 * 2. Converts each debt's `openingBalance` to signed MWK (`< 0` you owe,
 *    `> 0` owed to you) and clears `direction`.
 * 3. Auto-merges active same-name duplicate debts (case-insensitive) per user,
 *    preserving all movement history and netting opening balances.
 * 4. Invalidates cycle checkpoints for affected users so balances recompute
 *    cleanly as signed values.
 *
 * Run via: `npx convex run migrations:migrateDebtsToSigned '{}'`
 */
export const migrateDebtsToSigned = internalMutation({
  args: {
    userId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const debts = args.userId
      ? await ctx.db
          .query('debts')
          .withIndex('by_user', (q) => q.eq('userId', args.userId!))
          .collect()
      : await ctx.db.query('debts').collect()

    let migratedDebts = 0
    let migratedClaims = 0
    let mergedDuplicates = 0
    const affectedUsers = new Set<string>()

    // Normalize every debt's claims before clearing `debt.direction` so legacy
    // adjust polarities retain their original sign.
    for (const debt of debts) {
      const claims = await getClaimMovements(ctx, debt.userId, debt._id)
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
          migratedClaims += 1
          affectedUsers.add(debt.userId)
        }
      }

      if (debt.direction !== undefined) {
        const signedOpening = normalizeDebtOpeningBalance(
          debt.openingBalance,
          debt.direction,
        )
        await ctx.db.patch(debt._id, {
          openingBalance: signedOpening,
          direction: undefined,
        })
        debt.openingBalance = signedOpening
        debt.direction = undefined
        migratedDebts += 1
        affectedUsers.add(debt.userId)
      }
    }

    // Auto-merge active same-name duplicates per user (case-insensitive).
    const activeGroups = new Map<string, Array<Doc<'debts'>>>()
    for (const debt of debts) {
      if (debt.archivedAt !== undefined) continue
      const key = `${debt.userId}::${debt.name.trim().toLowerCase()}`
      const group = activeGroups.get(key) ?? []
      group.push(debt)
      activeGroups.set(key, group)
    }

    for (const group of activeGroups.values()) {
      if (group.length <= 1) continue
      group.sort((left, right) => {
        if (left.sortOrder !== right.sortOrder) {
          return left.sortOrder - right.sortOrder
        }
        return left._creationTime - right._creationTime
      })
      const [target, ...duplicates] = group
      let combinedOpening = target.openingBalance

      for (const source of duplicates) {
        const claims = await getClaimMovements(ctx, source.userId, source._id)
        for (const claim of claims) {
          await ctx.db.patch(claim._id, {
            debtId: target._id,
            payee: target.name,
          })
        }
        combinedOpening = roundDebtMoney(
          combinedOpening + source.openingBalance,
        )
        await ctx.db.delete(source._id)
        mergedDuplicates += 1
        affectedUsers.add(target.userId)
      }

      await ctx.db.patch(target._id, {
        openingBalance: combinedOpening,
      })
    }

    for (const userId of affectedUsers) {
      await invalidateAllCheckpoints(ctx, userId)
    }

    return {
      migratedDebts,
      migratedClaims,
      mergedDuplicates,
      clearedCheckpointsForUsers: affectedUsers.size,
    }
  },
})
