import { currencyToMwk, mwkToCurrency } from './fx.ts'

import type { AdjustPolarity, ClaimAction } from './claim.ts'

/** Where a draft came from. Later capture modes add their own source. */
export type DraftSource = 'manual' | 'text'

export type DraftCurrency = 'MWK' | 'USD'

/** Fields a source could not settle. The user must check these before saving. */
export type DraftField =
  | 'amount'
  | 'currency'
  | 'date'
  | 'payee'
  | 'category'
  | 'account'
  | 'toAccount'
  | 'incomeSource'
  | 'debt'
  | 'claimAction'

interface DraftBase {
  /** Identifies one intended ledger entry. Replaying it must post once. */
  requestId: string
  source: DraftSource
  /** In `currency`, exactly as entered. Never converted on the draft. */
  amount?: number
  currency?: DraftCurrency
  occurredAt?: number
  note?: string
  unresolved: DraftField[]
}

export interface ExpenseDraft extends DraftBase {
  type: 'expense'
  payee?: string
  categoryId?: string
  suggestedCategoryId?: string
  accountId?: string
  items?: string
  excludeFromBudget?: boolean
  fromSavings?: boolean
}

export interface IncomeDraft extends DraftBase {
  type: 'income'
  payee?: string
  accountId?: string
  sourceId?: string
}

export interface TransferDraft extends DraftBase {
  type: 'transfer'
  accountId?: string
  toAccountId?: string
  fromSavings?: boolean
}

/** Envelope moves have no account. They are not posted from Quick Add. */
export interface AllocationDraft extends DraftBase {
  type: 'allocation'
  payee?: string
}

export interface ClaimDraft extends DraftBase {
  type: 'claim'
  /** An existing debt, or `newDebtName` for one created on save. */
  debtId?: string
  newDebtName?: string
  restoreArchivedDebt?: boolean
  claimAction?: ClaimAction
  adjustPolarity?: AdjustPolarity
  accountId?: string
  fromSavings?: boolean
}

export type TransactionDraft =
  ExpenseDraft | IncomeDraft | TransferDraft | AllocationDraft | ClaimDraft

export function createRequestId() {
  // randomUUID is missing outside secure contexts, such as a phone opening
  // the dev server over plain HTTP.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}

/** What a save submits. `amount` is always MWK, whatever the account holds. */
export interface TransactionPayload {
  requestId?: string
  type: TransactionDraft['type']
  amount: number
  payee: string
  categoryId?: string
  suggestedCategoryId?: string
  accountId?: string
  toAccountId?: string
  sourceId?: string
  items?: string
  note?: string
  occurredAt?: number
  excludeFromBudget?: boolean
  fromSavings?: boolean
  debtId?: string
  newDebtName?: string
  restoreArchivedDebt?: boolean
  claimAction?: ClaimAction
  adjustPolarity?: AdjustPolarity
}

/**
 * Opens a draft in Quick Add for review. The sheet reads an amount without a
 * currency as MWK and only takes MWK for debts, so an amount it would misread
 * is left blank for the user to enter.
 */
export function draftToQuickAddInitial(draft: TransactionDraft) {
  if (draft.type === 'allocation') {
    throw new Error('Envelope moves are created from Spendable, not Quick add')
  }
  const { type, source: _, unresolved: __, amount, currency, ...fields } = draft
  const readable =
    currency === 'MWK' || (currency === 'USD' && type !== 'claim')
  return {
    ...fields,
    mode: type,
    ...(amount !== undefined && readable
      ? { amount, amountCurrency: currency }
      : {}),
  }
}

/** Converts a settled draft at `usdRate`. Throws rather than guess a field. */
export function draftToPayload(
  draft: TransactionDraft,
  usdRate: number,
): TransactionPayload {
  const { source: _, unresolved, amount, currency, ...fields } = draft
  if (unresolved.length > 0) {
    throw new Error(`Draft has unresolved fields: ${unresolved.join(', ')}`)
  }
  if (amount === undefined || currency === undefined) {
    throw new Error('Draft needs an amount and a currency')
  }
  return {
    ...fields,
    amount: currencyToMwk(amount, currency, usdRate),
    payee: draftPayee(draft),
  }
}

/** The same fallbacks Quick Add uses. The server names claims after the debt. */
function draftPayee(draft: TransactionDraft) {
  if (draft.type === 'transfer') return 'Transfer'
  if (draft.type === 'claim') return draft.newDebtName ?? 'Debt'
  if (draft.payee) return draft.payee
  if (draft.type === 'allocation') return 'Auto-save'
  return draft.type === 'income' ? 'Income' : 'Expense'
}

/** Restores the native amount using the rate the payload was converted at. */
export function payloadToDraft(
  payload: TransactionPayload & { requestId: string },
  source: DraftSource,
  currency: DraftCurrency,
  usdRate: number,
): TransactionDraft {
  const base = {
    requestId: payload.requestId,
    source,
    amount: mwkToCurrency(payload.amount, currency, usdRate),
    currency,
    occurredAt: payload.occurredAt,
    note: payload.note,
    unresolved: [],
  }
  switch (payload.type) {
    case 'expense':
      return {
        ...base,
        type: 'expense',
        payee: payload.payee,
        categoryId: payload.categoryId,
        suggestedCategoryId: payload.suggestedCategoryId,
        accountId: payload.accountId,
        items: payload.items,
        excludeFromBudget: payload.excludeFromBudget,
        fromSavings: payload.fromSavings,
      }
    case 'income':
      return {
        ...base,
        type: 'income',
        payee: payload.payee,
        accountId: payload.accountId,
        sourceId: payload.sourceId,
      }
    case 'transfer':
      return {
        ...base,
        type: 'transfer',
        accountId: payload.accountId,
        toAccountId: payload.toAccountId,
        fromSavings: payload.fromSavings,
      }
    case 'allocation':
      return { ...base, type: 'allocation', payee: payload.payee }
    case 'claim':
      return {
        ...base,
        type: 'claim',
        debtId: payload.debtId,
        newDebtName: payload.newDebtName,
        restoreArchivedDebt: payload.restoreArchivedDebt,
        claimAction: payload.claimAction,
        adjustPolarity: payload.adjustPolarity,
        accountId: payload.accountId,
        fromSavings: payload.fromSavings,
      }
  }
}

export function isRequestId(value: string) {
  return /^[\w-]{16,64}$/.test(value)
}

/**
 * Canonical text of what a save asks for, used to tell a replay from an edit
 * made under the same request ID. It covers the request, not the stored
 * transaction, which can later be edited or moved to a merged debt.
 *
 * Left out because they never reach the ledger entry: the suggestion that was
 * corrected, and a claim's payee, which the server takes from the debt. An
 * absent flag and a false one mean the same.
 */
export function requestContent(payload: TransactionPayload) {
  const { requestId: _, suggestedCategoryId: __, payee, ...rest } = payload
  const content = payload.type === 'claim' ? rest : { ...rest, payee }
  return JSON.stringify(
    Object.entries<unknown>(content)
      .filter(([, value]) => value !== undefined && value !== false)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
}
