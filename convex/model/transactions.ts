import { normalizeAlias } from '../../shared/expense-aliases'
import {
  CORRECTIONS_REQUIRED,
  nextCorrectionCount,
} from '../../shared/expense-rules'
import { ConvexError } from 'convex/values'
import {
  assertDebtClaimMutable,
  claimAllowsFromSavings,
  claimForbidsAccount,
} from '../../shared/claim'
import {
  accountBalanceImpacts,
  assertUsdRate,
  roundMoney,
} from '../../shared/fx'
import { isRequestId, requestContent } from '../../shared/transaction-draft'
import { requireActiveAccount } from './accounts'
import { getCategories } from './categories'
import {
  assertPositiveAmount,
  requireOwnedAccount,
  requireSettings,
} from './core'
import {
  assertUniqueDebtName,
  requireOwnedDebt,
  validateDebtName,
} from './debts'

import type {
  StoredAdjustPolarity,
  StoredClaimAction,
} from '../../shared/claim'
import type { TransactionPayload } from '../../shared/transaction-draft'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import type { ReadCtx } from './core'

export type TransactionInput = {
  type: Doc<'transactions'>['type']
  amount: number
  categoryId?: string
  accountId?: Id<'accounts'>
  toAccountId?: Id<'accounts'>
  sourceId?: Id<'incomeSources'>
  debtId?: Id<'debts'>
  newDebtName?: string
  restoreArchivedDebt?: boolean
  claimAction?: StoredClaimAction
  adjustPolarity?: StoredAdjustPolarity
  excludeFromBudget?: boolean
  fxRate?: number
}

function assertFromSavingsType(
  type: Doc<'transactions'>['type'],
  fromSavings: boolean | undefined,
  claimAction?: StoredClaimAction,
  hasAccount?: boolean,
) {
  if (!fromSavings) return
  if (type === 'expense' || type === 'transfer') return
  if (
    type === 'claim' &&
    claimAction &&
    claimAllowsFromSavings(claimAction, Boolean(hasAccount))
  ) {
    return
  }
  throw new Error(
    'Savings spending is only valid for expenses, transfers, and debt payments from an account',
  )
}

export function resolveEnvelopeFields(
  type: Doc<'transactions'>['type'],
  fromSavings: boolean | undefined,
  excludeFromBudget: boolean | undefined,
  claimAction?: StoredClaimAction,
  hasAccount?: boolean,
) {
  assertFromSavingsType(type, fromSavings, claimAction, hasAccount)
  return {
    walletId: fromSavings ? 'savings' : 'spending',
    excludeFromBudget:
      fromSavings && type === 'expense' ? true : (excludeFromBudget ?? false),
  }
}

export async function requireOwnedTransaction(
  ctx: ReadCtx,
  userId: string,
  transactionId: Id<'transactions'>,
) {
  const transaction = await ctx.db.get(transactionId)

  if (!transaction || transaction.userId !== userId) {
    throw new Error('Transaction not found')
  }

  return transaction
}

export async function assertMutableUserTransaction(
  ctx: ReadCtx,
  transaction: Doc<'transactions'>,
  action: 'edited' | 'deleted',
) {
  if (transaction.adjustment) {
    throw new Error(`Generated transactions cannot be ${action}`)
  }
  if (transaction.type === 'allocation') {
    throw new Error(`Generated transactions cannot be ${action}`)
  }

  if (transaction.type === 'claim' && transaction.debtId) {
    const debt = await requireOwnedDebt(
      ctx,
      transaction.userId,
      transaction.debtId,
    )
    assertDebtClaimMutable(debt.archivedAt, action)
  }

  if (transaction.type !== 'income' || action === 'edited') return

  const autoSaveEvent = await ctx.db
    .query('autoSaveEvents')
    .withIndex('by_transaction', (q) => q.eq('transactionId', transaction._id))
    .first()
  if (autoSaveEvent) {
    throw new ConvexError(
      `This income's auto-save has already been handled, so it cannot be ${action}`,
    )
  }
}

/**
 * Income whose savings proposal was confirmed or dismissed stays editable
 * (source, account, payee, date, amount), but it must remain income and cannot
 * drop below a confirmed auto-save, so the Savings move it funded stays valid.
 */
export async function assertHandledIncomeEdit(
  ctx: ReadCtx,
  transaction: Doc<'transactions'>,
  next: { type: Doc<'transactions'>['type']; amount: number },
) {
  if (transaction.type !== 'income') return

  const autoSaveEvent = await ctx.db
    .query('autoSaveEvents')
    .withIndex('by_transaction', (q) => q.eq('transactionId', transaction._id))
    .first()
  if (!autoSaveEvent) return
  if (next.type !== 'income') {
    throw new ConvexError(
      "This income's auto-save has already been handled, so it must stay income",
    )
  }
  if (
    autoSaveEvent.status === 'confirmed' &&
    next.amount < autoSaveEvent.amount
  ) {
    throw new ConvexError(
      'Income cannot be less than the amount already auto-saved',
    )
  }
}

export async function requireOwnedIncomeTransaction(
  ctx: ReadCtx,
  userId: string,
  transactionId: Id<'transactions'>,
) {
  const transaction = await ctx.db.get(transactionId)

  if (
    !transaction ||
    transaction.userId !== userId ||
    transaction.type !== 'income' ||
    transaction.adjustment
  ) {
    throw new Error('Income transaction not found')
  }

  return transaction
}

export async function assertNoAutoSaveEvent(
  ctx: ReadCtx,
  transactionId: Id<'transactions'>,
) {
  const existing = await ctx.db
    .query('autoSaveEvents')
    .withIndex('by_transaction', (q) => q.eq('transactionId', transactionId))
    .first()

  if (existing) {
    throw new ConvexError('This auto-save has already been handled')
  }
}

async function validateClaimInput(
  ctx: ReadCtx,
  userId: string,
  input: TransactionInput,
  options?: {
    allowArchived?: boolean
    allowArchivedAccountId?: Id<'accounts'>
  },
) {
  if (input.debtId && input.newDebtName !== undefined) {
    throw new Error('Choose either an existing debt or a new debt name')
  }
  if (!input.debtId && input.newDebtName === undefined) {
    throw new ConvexError('Choose a person or enter a new name')
  }
  if (!input.claimAction) {
    throw new Error('A claim action is required')
  }
  if (input.categoryId) {
    throw new Error('A category is only valid for expenses')
  }
  if (input.sourceId) {
    throw new Error('sourceId is only valid for income transactions')
  }
  if (input.toAccountId) {
    throw new Error('A destination account is only valid for transfers')
  }
  if (input.claimAction === 'adjust') {
    if (!input.adjustPolarity) {
      throw new ConvexError(
        'Choose which way this adjustment shifts the balance',
      )
    }
  } else if (input.adjustPolarity) {
    throw new Error('Adjust polarity is only valid for adjustments')
  }

  if (input.newDebtName !== undefined) {
    const name = validateDebtName(input.newDebtName)
    await assertUniqueDebtName(ctx, userId, name)
  } else if (input.debtId) {
    const debt = await requireOwnedDebt(ctx, userId, input.debtId)
    if (debt.archivedAt !== undefined) {
      if (input.restoreArchivedDebt) {
        const name = validateDebtName(debt.name)
        await assertUniqueDebtName(ctx, userId, name, debt._id)
      } else if (!options?.allowArchived) {
        throw new ConvexError('Unarchive this debt before logging a movement')
      }
    }
  }

  if (claimForbidsAccount(input.claimAction) && input.accountId) {
    throw new Error('Adjustments cannot be tied to an account')
  }
  if (input.accountId) {
    const account = await requireActiveAccount(
      ctx,
      userId,
      input.accountId,
      options?.allowArchivedAccountId,
    )
    if (account.currency !== 'MWK') {
      throw new ConvexError('Debt payments can only use MWK accounts')
    }
  }
}

export async function validateTransactionInput(
  ctx: ReadCtx,
  userId: string,
  input: TransactionInput,
  options?: {
    allowArchivedDebt?: boolean
    allowArchivedSourceId?: Id<'incomeSources'>
    /** The accounts an edited transaction already used, archived or not. */
    allowArchivedAccounts?: {
      accountId?: Id<'accounts'>
      toAccountId?: Id<'accounts'>
    }
  },
) {
  assertPositiveAmount(input.amount)

  if (input.type === 'allocation') {
    if (input.accountId) {
      throw new Error('Allocations cannot be tied to an account')
    }
    if (input.toAccountId) {
      throw new Error('A destination account is only valid for transfers')
    }
    if (input.categoryId) {
      throw new Error('A category is only valid for expenses')
    }
    if (input.sourceId) {
      throw new Error('sourceId is only valid for income transactions')
    }
    if (input.debtId || input.claimAction) {
      throw new Error('Allocations cannot be tied to a debt')
    }
    return
  }

  if (input.type === 'claim') {
    await validateClaimInput(ctx, userId, input, {
      allowArchived: options?.allowArchivedDebt,
      allowArchivedAccountId: options?.allowArchivedAccounts?.accountId,
    })
    return
  }

  if (
    input.debtId ||
    input.newDebtName !== undefined ||
    input.restoreArchivedDebt ||
    input.claimAction ||
    input.adjustPolarity
  ) {
    throw new Error('Debt fields are only valid for claim transactions')
  }

  if (!input.accountId) {
    throw new Error('An account is required')
  }
  await requireActiveAccount(
    ctx,
    userId,
    input.accountId,
    options?.allowArchivedAccounts?.accountId,
  )

  if (input.type === 'expense') {
    if (!input.categoryId) {
      throw new ConvexError('Choose a category for this expense')
    }
    const category = (await getCategories(ctx, userId)).find(
      (candidate) => candidate.key === input.categoryId,
    )
    if (!category || category.archivedAt !== undefined) {
      throw new Error('Expense category not found')
    }
  } else if (input.categoryId) {
    throw new Error('A category is only valid for expenses')
  }

  if (input.excludeFromBudget && input.type !== 'expense') {
    throw new Error('Only expenses can be excluded from the spending plan')
  }

  if (input.sourceId) {
    if (input.type !== 'income') {
      throw new Error('sourceId is only valid for income transactions')
    }
    const source = await ctx.db.get(input.sourceId)
    if (
      !source ||
      source.userId !== userId ||
      (source.archivedAt !== undefined &&
        input.sourceId !== options?.allowArchivedSourceId)
    ) {
      throw new Error('Income source not found')
    }
  }

  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new ConvexError('Choose an account to move the money to')
    }
    if (input.toAccountId === input.accountId) {
      throw new ConvexError('Choose two different accounts for a transfer')
    }
    await requireActiveAccount(
      ctx,
      userId,
      input.toAccountId,
      options?.allowArchivedAccounts?.toAccountId,
    )
  } else if (input.toAccountId) {
    throw new Error('A destination account is only valid for transfers')
  }
}

async function loadAccountCurrencies(
  ctx: MutationCtx,
  userId: string,
  input: TransactionInput | null,
  currencyByAccountId: Map<string, Doc<'accounts'>['currency']>,
) {
  if (!input) return
  for (const accountId of [input.accountId, input.toAccountId]) {
    if (!accountId || currencyByAccountId.has(accountId)) continue
    const account = await requireOwnedAccount(ctx, userId, accountId)
    currencyByAccountId.set(account._id, account.currency)
  }
}

export async function withCapturedFxRate(
  ctx: ReadCtx,
  userId: string,
  input: TransactionInput,
): Promise<TransactionInput> {
  if (input.fxRate !== undefined) {
    assertUsdRate(input.fxRate)
    return input
  }

  for (const accountId of [input.accountId, input.toAccountId]) {
    if (!accountId) continue
    const account = await requireOwnedAccount(ctx, userId, accountId)
    if (account.currency === 'USD') {
      const settings = await requireSettings(ctx, userId)
      assertUsdRate(settings.usdRate)
      return { ...input, fxRate: settings.usdRate }
    }
  }

  return input
}

function getAccountBalanceImpacts(
  input: TransactionInput,
  currencyByAccountId: Map<string, Doc<'accounts'>['currency']>,
) {
  const impacts = accountBalanceImpacts({
    type: input.type,
    amount: input.amount,
    accountId: input.accountId,
    toAccountId: input.toAccountId,
    claimAction: input.claimAction,
    currencyByAccountId,
    usdRate: input.fxRate,
  })
  const typed = new Map<Id<'accounts'>, number>()
  for (const [accountId, amount] of impacts) {
    typed.set(accountId as Id<'accounts'>, amount)
  }
  return typed
}

export async function applyTransactionBalanceTransition(
  ctx: MutationCtx,
  userId: string,
  previous: TransactionInput | null,
  next: TransactionInput | null,
) {
  const currencyByAccountId = new Map<string, Doc<'accounts'>['currency']>()
  await loadAccountCurrencies(ctx, userId, previous, currencyByAccountId)
  const nextInput = next ? await withCapturedFxRate(ctx, userId, next) : null
  await loadAccountCurrencies(ctx, userId, nextInput, currencyByAccountId)

  if (previous && previous.fxRate === undefined) {
    const previousTouchesUsd = [previous.accountId, previous.toAccountId].some(
      (accountId) =>
        accountId !== undefined && currencyByAccountId.get(accountId) === 'USD',
    )
    if (previousTouchesUsd) {
      throw new Error(
        'This USD transfer is missing a stored exchange rate. Run the FX repair before editing or deleting it.',
      )
    }
  }

  const changes = new Map<Id<'accounts'>, number>()
  const addChange = (accountId: Id<'accounts'>, amount: number) => {
    changes.set(accountId, (changes.get(accountId) ?? 0) + amount)
  }

  if (previous) {
    for (const [accountId, amount] of getAccountBalanceImpacts(
      previous,
      currencyByAccountId,
    )) {
      addChange(accountId, -amount)
    }
  }
  if (nextInput) {
    for (const [accountId, amount] of getAccountBalanceImpacts(
      nextInput,
      currencyByAccountId,
    )) {
      addChange(accountId, amount)
    }
  }

  for (const [accountId, change] of changes) {
    if (change === 0) continue
    const account = await requireOwnedAccount(ctx, userId, accountId)
    // Archived accounts stay at zero; moving their money needs a restore first.
    if (account.archivedAt !== undefined) {
      throw new ConvexError(
        `Restore ${account.name} in Settings before changing how much moved through it`,
      )
    }
    await ctx.db.patch(account._id, {
      balance: roundMoney(account.balance + change),
    })
  }
}

// Called in the posting transaction. A rejected or cancelled expense cannot
// teach a preference, and preference changes never replay a balance impact.
export async function recordExpenseCorrection(
  ctx: MutationCtx,
  userId: string,
  expense: TransactionInput & { payee: string },
  suggestedCategoryId: string,
) {
  const { accountId, categoryId, payee } = expense
  const payeeKey = normalizeAlias(payee)
  if (
    expense.type !== 'expense' ||
    !accountId ||
    !categoryId ||
    !payeeKey ||
    payeeKey.length > 256
  )
    return
  const existing = await ctx.db
    .query('expenseRules')
    .withIndex('by_user_and_target', (q) =>
      q
        .eq('userId', userId)
        .eq('accountId', accountId)
        .eq('payeeKey', payeeKey),
    )
    .unique()
  if (existing?.active || existing?.count === CORRECTIONS_REQUIRED) return
  const count = nextCorrectionCount(existing, suggestedCategoryId, categoryId)
  if (!count) {
    if (existing) await ctx.db.delete(existing._id)
    return
  }
  const categories = await getCategories(ctx, userId)
  if (
    ![categoryId, suggestedCategoryId].every((key) =>
      categories.some(
        (c) => c.key === key && c.archivedAt === undefined && !c.isSystem,
      ),
    )
  )
    return
  const row = {
    userId,
    payeeKey,
    payee,
    accountId,
    suggestedCategoryId,
    categoryId,
    count,
    active: false,
  }
  if (existing) await ctx.db.patch(existing._id, row)
  else await ctx.db.insert('expenseRules', row)
}

async function hashRequestContent(payload: TransactionPayload) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(requestContent(payload)),
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

/**
 * Returns the transaction this user already posted under `requestId`, or null
 * for a new request. Call it before validating: the first save may have made
 * its own input invalid, for example by creating the debt it names.
 *
 * Reading the index here and inserting in the same mutation is what makes
 * concurrent replays safe. Convex reruns the one that commits second.
 */
export async function findPostedTransaction(
  ctx: ReadCtx,
  userId: string,
  requestId: string,
  payload: TransactionPayload,
) {
  if (!isRequestId(requestId)) throw new Error('Invalid request ID')
  const posted = await ctx.db
    .query('postedRequests')
    .withIndex('by_user_and_request', (q) =>
      q.eq('userId', userId).eq('requestId', requestId),
    )
    .unique()
  if (!posted) return null
  if (!(await ctx.db.get(posted.transactionId))) {
    throw new ConvexError(
      'This entry was saved and then deleted. Start a new entry to log it again.',
    )
  }
  if (posted.contentHash !== (await hashRequestContent(payload))) {
    throw new ConvexError(
      'This entry is already saved with different details. Close this and edit the saved entry instead.',
    )
  }
  return posted.transactionId
}

/** Call in the mutation that posts the entry, so a rejected save records nothing. */
export async function recordPostedRequest(
  ctx: MutationCtx,
  userId: string,
  requestId: string,
  payload: TransactionPayload,
  transactionId: Id<'transactions'>,
) {
  await ctx.db.insert('postedRequests', {
    userId,
    requestId,
    contentHash: await hashRequestContent(payload),
    transactionId,
  })
}
