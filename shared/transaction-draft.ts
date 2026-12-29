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
