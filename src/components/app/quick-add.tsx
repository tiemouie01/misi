import {
  ArchiveRestore,
  CalendarIcon,
  ChevronDown,
  Delete,
  PiggyBank,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { AccountPicker } from '#/components/app/account-picker'
import { ExpensePreferences } from '#/components/app/expense-preferences'
import { ExpenseShortcuts } from '#/components/app/expense-shortcuts'
import {
  TEXT_ENTRY_ID,
  TextEntry,
  checkSentence,
  textEntryFailures,
} from '#/components/app/text-entry'
import { CategoryPicker } from '#/components/app/category-picker'
import { GlassLens } from '#/components/liquid-glass/glass-lens'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Calendar } from '#/components/ui/calendar'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Switch } from '#/components/ui/switch'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { LensHighlight, lensItemClassName } from '#/components/ui/toggle'
import {
  currencyToMwk,
  formatK,
  formatUsd,
  isSpendableAccount,
  mwkToCurrency,
} from '#/lib/app-data'
import { firstExpenseCategoryKey, resolveCategory } from '#/lib/categories'
import { cn } from '#/lib/utils'
import {
  CLAIM_ACTIONS,
  adjustPolarityChipLabel,
  balanceAfterReplacement,
  claimActionLabel,
  claimAllowsFromSavings,
  claimBalanceDelta,
  claimForbidsAccount,
  defaultClaimAction,
  describeMovementPreview,
} from '../../../shared/claim'
import {
  ONE_TAP_RECENTS_LIMIT,
  rankExpenseTemplates,
} from '../../../shared/one-tap-recents'
import {
  MAX_CALCULATOR_AMOUNT,
  appendCalculatorKey,
  evaluateExpression,
  formatExpression,
  hasOperator,
  isCalculatorOperator,
} from '../../../shared/calculator'

import type {
  Account,
  AdjustPolarity,
  ClaimAction,
  Debt,
  QuickAddInitial,
  QuickAddPayload,
  RecentTransaction,
  TxnType,
} from '#/lib/app-data'
import type { Doc } from '../../../convex/_generated/dataModel'
import {
  contextualTemplates,
  suggestionHeading,
} from '../../../shared/quick-add-context'
import { transactionDayLabel } from '../../../shared/dashboard-dates'
import { correctedTarget } from '../../../shared/expense-rules'
import { carryTextAmount, parseTextEntry } from '../../../shared/text-entry'
import { createRequestId } from '../../../shared/transaction-draft'
import {
  expenseTargetKey,
  normalizeAlias,
} from '../../../shared/expense-aliases'
import type { ExpenseTarget } from '../../../shared/expense-aliases'
import type { Category } from '#/lib/categories'
import type { ExpenseTemplate } from '../../../shared/one-tap-recents'
import type { TextAmount } from '../../../shared/text-entry'
import type { DraftField } from '../../../shared/transaction-draft'

interface QuickAddIncomeSource {
  id: string
  name: string
  savingsRate?: number
  isAnchor?: boolean
}

interface QuickAddSheetProps {
  initial: QuickAddInitial
  categories: Category[]
  accounts: Account[]
  debts?: Debt[]
  incomeSources?: QuickAddIncomeSource[]
  recents?: RecentTransaction[]
  expenseRules?: Doc<'expenseRules'>[]
  paydayDay?: number
  expenseAliases?: Doc<'expenseAliases'>[]
  expenseTemplates?: ExpenseTemplate[]
  /** Category keys ranked by recent use, most used first. */
  categoryUsage?: string[]
  defaultExpenseAccountId: string
  defaultTransferFromAccountId: string
  defaultTransferToAccountId: string
  usdRate: number
  reconcileNote: string
  autoSaveRateForSource: (sourceId?: string) => number
  resolveAccountId: (accountId: string) => string
  error?: string | null
  onClose: () => void
  onSave: (payload: QuickAddPayload) => void
  onDelete?: () => void
}

function defaultIncomeSourceId(sources: readonly QuickAddIncomeSource[]) {
  const anchor = sources.find((source) => source.isAnchor)
  if (anchor) return anchor.id
  return sources.length > 0 ? sources[0].id : ''
}

function occurredAtFromDate(date: Date) {
  const next = new Date(date)
  next.setHours(12, 0, 0, 0)
  return next.getTime()
}

const transactionDateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

function formatTransactionDate(occurredAt: number) {
  return transactionDateFormat.format(new Date(occurredAt))
}

// Digits in phone order with the operators down the right-hand side.
const KEYPAD_KEYS = [
  '1',
  '2',
  '3',
  '/',
  '4',
  '5',
  '6',
  '*',
  '7',
  '8',
  '9',
  '-',
  '.',
  '0',
  'backspace',
  '+',
]

const OPERATOR_KEYS = new Set(['/', '*', '-', '+'])

// Glass keys drawn in CSS: real glass on all sixteen would slow the sheet down.
// A light rim keeps the number keys distinct from the tinted operators.
const GLASS_KEY_CLASS =
  'border border-(--line) bg-(--chip-bg) text-sea-ink shadow-[inset_0_1px_0_var(--inset-glint),0_2px_4px_var(--well-shade)] hover:border-lagoon-deep/40 hover:bg-(--link-bg-hover) hover:text-sea-ink active:scale-[0.96] active:bg-lagoon/20'

const KEYPAD_KEY_CLASS = cn(
  GLASS_KEY_CLASS,
  'h-[clamp(2.75rem,6dvh,3.25rem)] min-w-0 touch-manipulation rounded-2xl px-0 text-xl font-semibold',
)

const KEY_LABELS: Partial<Record<string, { symbol: string; name: string }>> = {
  '.': { symbol: '.', name: 'Decimal point' },
  '/': { symbol: '÷', name: 'Divide' },
  '*': { symbol: '×', name: 'Multiply' },
  '-': { symbol: '−', name: 'Subtract' },
  '+': { symbol: '+', name: 'Add' },
}

function amountToDigits(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) return ''
  return String(Math.round(amount * 100) / 100)
}

/** The fields each type of entry shows, in the order they appear. */
const TEXT_FIELDS: Record<TxnType, DraftField[]> = {
  expense: ['amount', 'currency', 'category', 'account', 'date'],
  income: ['amount', 'currency', 'account', 'incomeSource', 'date'],
  transfer: ['amount', 'currency', 'account', 'toAccount', 'date'],
  claim: ['amount', 'currency', 'debt', 'claimAction', 'account', 'date'],
  allocation: [],
}

/** Null when the MWK amount is worth less than a cent at this rate. */
function usdLegAmount(mwkAmount: number, usdRate: number) {
  try {
    return mwkToCurrency(mwkAmount, 'USD', usdRate)
  } catch {
    return null
  }
}

function formatTransferLeg(
  account: Account,
  mwkAmount: number,
  usdRate: number,
  sign: '+' | '−',
) {
  let native = formatK(mwkAmount)
  if (account.currency === 'USD') {
    const usd = usdLegAmount(mwkAmount, usdRate)
    native = usd === null ? '<$0.01' : formatUsd(usd)
  }
  return `${account.name} ${sign}${native}`
}

function formatAmountDigitsDisplay(
  digits: string,
  currency: Account['currency'],
) {
  const prefix = currency === 'USD' ? '$ ' : 'K '
  return `${prefix}${formatExpression(digits) || '0'}`
}

function formatEnteredAmount(value: number, currency: Account['currency']) {
  return currency === 'USD' ? formatUsd(value) : formatK(value)
}

function TransactionDatePicker({
  occurredAt,
  needsCheck,
  onChange,
}: {
  occurredAt: number
  /** No date is settled yet, so show none as chosen. */
  needsCheck: boolean
  onChange: (occurredAt: number) => void
}) {
  const [open, setOpen] = useState(false)
  const selected = new Date(occurredAt)

  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={cn(
            'h-10 w-[9.25rem] max-w-full shrink justify-start glass-well rounded-xl border px-3 font-semibold text-sea-ink',
            needsCheck && 'text-coral-deep',
          )}
          aria-label={
            needsCheck ? 'Choose the transaction date' : 'Transaction date'
          }
        >
          <CalendarIcon className="size-4 shrink-0 text-lagoon-deep" />
          <span className="truncate">
            {needsCheck ? 'Choose date' : formatTransactionDate(occurredAt)}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={needsCheck ? undefined : selected}
          defaultMonth={selected}
          onSelect={(date) => {
            if (!date) return
            onChange(occurredAtFromDate(date))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** Looks like a `ToggleGroup`, as plain pressed buttons. */
function ModeSwitch({
  modes,
  mode,
  onSelect,
}: {
  modes: TxnType[]
  mode: TxnType
  onSelect: (mode: TxnType) => void
}) {
  // The lens measures the page as it mounts, which would hold up the sheet.
  const [lens, setLens] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLens(true), 400)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div
      data-glass-host=""
      className={cn(
        'relative isolate mr-10 grid h-11 min-w-0 gap-0.5 rounded-full bg-(--track) p-1 sm:h-10',
        modes.length === 3 ? 'grid-cols-3' : 'grid-cols-4',
      )}
    >
      {lens && <GlassLens value={mode} />}
      {modes.map((type) => (
        <Button
          key={type}
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={mode === type}
          data-state={mode === type ? 'on' : 'off'}
          className={cn(
            lensItemClassName,
            'h-full w-full min-w-0 px-1 text-[0.6875rem] font-bold hover:bg-transparent data-[state=on]:hover:text-(--lens-ink) min-[360px]:text-xs sm:px-1.5',
          )}
          onClick={() => onSelect(type)}
        >
          <LensHighlight selected={mode === type}>
            <span className="truncate">
              {type === 'claim'
                ? 'Debt'
                : `${type[0].toUpperCase()}${type.slice(1)}`}
            </span>
          </LensHighlight>
        </Button>
      ))}
    </div>
  )
}

function visibleRecents(recents: RecentTransaction[], categories: Category[]) {
  return recents.filter((recent) => {
    const category = resolveCategory(categories, recent.categoryId)
    return Boolean(category && !category.archived && !category.isSystem)
  })
}

/**
 * Recents store MWK amounts; show the account's native amount when the account
 * is a USD one. Falls back to the stored MWK amount if the rate is unusable.
 */
function recentDisplayAmount(
  recent: RecentTransaction,
  account: Account | undefined,
  usdRate: number,
): { amount: number; currency: Account['currency'] } {
  if (recent.amountCurrency)
    return { amount: recent.amount, currency: recent.amountCurrency }
  if (account?.currency === 'USD' && usdRate > 0) {
    try {
      return {
        amount: mwkToCurrency(recent.amount, 'USD', usdRate),
        currency: 'USD',
      }
    } catch {
      // Treat an unusable rate as if the account were MWK.
    }
  }
  return { amount: recent.amount, currency: 'MWK' }
}

type ExpenseChip = RecentTransaction | ExpenseTemplate

function RecentChips({
  recents,
  categories,
  accounts,
  usdRate,
  onSelect,
}: {
  recents: ExpenseChip[]
  categories: Category[]
  accounts: Account[]
  usdRate: number
  onSelect: (recent: ExpenseChip) => void
}) {
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {recents.map((recent) => {
        const category = resolveCategory(categories, recent.categoryId)
        if (!category) return null
        const Icon = category.icon
        const account = accounts.find(
          (candidate) => candidate.id === recent.accountId,
        )
        const display =
          'amount' in recent
            ? recentDisplayAmount(recent, account, usdRate)
            : null
        const detail = display
          ? formatEnteredAmount(display.amount, display.currency)
          : account?.name
        return (
          <Button
            key={expenseTargetKey(recent)}
            type="button"
            variant="ghost"
            className={cn(
              GLASS_KEY_CLASS,
              'h-auto min-h-10 max-w-full px-3.5 py-2 font-semibold sm:min-h-0',
            )}
            onClick={() => onSelect(recent)}
          >
            <Icon className="size-4" style={{ color: category.color }} />
            <span className="truncate">{recent.payee}</span>
            <span className="truncate text-sea-ink-soft tabular-nums">
              {detail}
            </span>
          </Button>
        )
      })}
    </div>
  )
}

/** Marks a field that typed text left open. */
function CheckMark({ show }: { show: boolean }) {
  return show ? <span className="text-coral-deep"> · Choose one</span> : null
}

/** What typed text left for the user, cleared field by field. */
interface TextCheck {
  type: TxnType
  open: DraftField[]
  typed: Partial<Record<DraftField, string>>
  /** The amount as typed, until it is changed by hand on a chosen account. */
  amount?: TextAmount
  note?: string
  readAt: number
}

function ClaimFields({
  debts,
  allDebts,
  mwkAccounts,
  debtId,
  creatingNew,
  newDebtName,
  restoreArchivedDebt,
  claimAction,
  adjustPolarity,
  accountId,
  fromSavings,
  needsCheck,
  lockDebt,
  baseBalance,
  previewSummary,
  hasAmount,
  onSelectDebt,
  onStartCreate,
  onNewDebtName,
  onRestoreArchived,
  onClaimAction,
  onAdjustPolarity,
  onAccountId,
  onFromSavings,
}: {
  debts: Debt[]
  allDebts: Debt[]
  mwkAccounts: Account[]
  debtId: string
  creatingNew: boolean
  newDebtName: string
  restoreArchivedDebt: boolean
  claimAction: ClaimAction
  adjustPolarity: AdjustPolarity
  accountId: string
  fromSavings: boolean
  /** Fields typed text left open. Nothing is shown as chosen for them. */
  needsCheck: ReadonlySet<DraftField>
  lockDebt: boolean
  baseBalance: number
  previewSummary: string | null
  hasAmount: boolean
  onSelectDebt: (id: string) => void
  onStartCreate: () => void
  onNewDebtName: (value: string) => void
  onRestoreArchived: (debt: Debt) => void
  onClaimAction: (action: ClaimAction) => void
  onAdjustPolarity: (polarity: AdjustPolarity) => void
  onAccountId: (id: string) => void
  onFromSavings: (value: boolean) => void
}) {
  const hidesAccount = claimForbidsAccount(claimAction)
  const showFromSavings = claimAllowsFromSavings(
    claimAction,
    Boolean(accountId),
  )
  const trimmedNew = newDebtName.trim().toLowerCase()
  const activeMatch =
    creatingNew && trimmedNew
      ? allDebts.find(
          (debt) => !debt.archived && debt.name.toLowerCase() === trimmedNew,
        )
      : undefined
  const archivedMatch =
    creatingNew && trimmedNew && !activeMatch
      ? allDebts.find(
          (debt) => debt.archived && debt.name.toLowerCase() === trimmedNew,
        )
      : undefined

  return (
    <>
      <fieldset id="quick-add-debt" className="mt-5">
        <legend className="field-label mb-2">
          Person or debt
          <CheckMark show={needsCheck.has('debt')} />
        </legend>
        <div className="flex min-w-0 flex-wrap gap-2">
          {debts.map((debt) => (
            <Button
              key={debt.id}
              type="button"
              variant="chip"
              size="chip"
              disabled={lockDebt}
              aria-pressed={!creatingNew && debtId === debt.id}
              className="max-w-full"
              onClick={() => onSelectDebt(debt.id)}
            >
              <span className="truncate">{debt.name}</span>
              {restoreArchivedDebt && debtId === debt.id && (
                <span className="shrink-0 text-sea-ink-soft">· restore</span>
              )}
            </Button>
          ))}
          {!lockDebt && (
            <Button
              type="button"
              variant="chip"
              size="chip"
              aria-pressed={creatingNew}
              // Holds a typed name, which analytics must not record.
              className="ph-no-capture max-w-full"
              onClick={onStartCreate}
            >
              <Plus className="size-3.5" />
              <span className="truncate">
                {needsCheck.has('debt') && newDebtName
                  ? `New: ${newDebtName}`
                  : 'New'}
              </span>
            </Button>
          )}
        </div>
        {creatingNew && !lockDebt && (
          <div className="mt-2.5 space-y-2">
            <Label htmlFor="quick-add-new-debt" className="sr-only">
              New person or debt name
            </Label>
            <Input
              id="quick-add-new-debt"
              className="px-4 py-2.5 font-semibold placeholder:font-normal"
              placeholder="Name — e.g. Chisomo or Car loan"
              value={newDebtName}
              onChange={(event) => onNewDebtName(event.target.value)}
            />
            {activeMatch && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-coral/8 px-3 py-2 text-xs font-semibold text-coral-deep">
                <span>{activeMatch.name} already exists.</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs font-bold text-sea-ink"
                  onClick={() => onSelectDebt(activeMatch.id)}
                >
                  Use {activeMatch.name}
                </Button>
              </div>
            )}
            {archivedMatch && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-lagoon/12 px-3 py-2 text-xs font-semibold text-sea-ink">
                <span>
                  {archivedMatch.name} is archived. Restore to keep its history?
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs font-bold text-lagoon-deep"
                  onClick={() => onRestoreArchived(archivedMatch)}
                >
                  <ArchiveRestore className="size-3.5" />
                  Restore {archivedMatch.name}
                </Button>
              </div>
            )}
          </div>
        )}
        {previewSummary && (
          <p
            className={cn(
              'mt-2 text-xs',
              hasAmount ? 'font-semibold text-sea-ink' : 'text-sea-ink-soft',
            )}
          >
            {previewSummary}
          </p>
        )}
      </fieldset>
      <fieldset id="quick-add-claimAction" className="mt-4">
        <legend className="field-label mb-2">
          Direction
          <CheckMark show={needsCheck.has('claimAction')} />
        </legend>
        <div className="flex min-w-0 flex-wrap gap-2">
          {CLAIM_ACTIONS.map((action) => (
            <Button
              key={action}
              type="button"
              variant="chip"
              size="chip"
              aria-pressed={
                !needsCheck.has('claimAction') && claimAction === action
              }
              onClick={() => onClaimAction(action)}
            >
              {claimActionLabel(action)}
            </Button>
          ))}
        </div>
      </fieldset>
      {claimAction === 'adjust' && (
        <fieldset className="mt-4">
          <legend className="field-label mb-2">Shift balance</legend>
          <div className="flex flex-wrap gap-2">
            {(['toward_owed_to_you', 'toward_you_owe'] as const).map(
              (polarity) => (
                <Button
                  key={polarity}
                  type="button"
                  variant="chip"
                  size="chip"
                  aria-pressed={adjustPolarity === polarity}
                  onClick={() => onAdjustPolarity(polarity)}
                >
                  {adjustPolarityChipLabel(polarity, baseBalance)}
                </Button>
              ),
            )}
          </div>
        </fieldset>
      )}
      {!hidesAccount && (
        <fieldset id="quick-add-account" className="mt-5">
          <legend className="field-label mb-2">
            {needsCheck.has('account') ? 'Account' : 'Account (optional)'}
            <CheckMark show={needsCheck.has('account')} />
          </legend>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button
              type="button"
              variant="chip"
              size="chip"
              aria-pressed={!accountId && !needsCheck.has('account')}
              onClick={() => onAccountId('')}
            >
              Balance only
            </Button>
            {mwkAccounts.map((account) => (
              <Button
                key={account.id}
                type="button"
                variant="chip"
                size="chip"
                aria-pressed={accountId === account.id}
                className="max-w-full"
                onClick={() => onAccountId(account.id)}
              >
                <span className="truncate">{account.name}</span>
              </Button>
            ))}
          </div>
          {!accountId && !needsCheck.has('account') && (
            <p className="mt-1.5 text-xs text-sea-ink-soft">
              Updates the balance without changing any account.
            </p>
          )}
        </fieldset>
      )}
      {showFromSavings && (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-(--line) px-4 py-3">
          <div className="min-w-0">
            <Label
              htmlFor="quick-add-claim-from-savings"
              className="font-bold text-sea-ink"
            >
              From savings
            </Label>
            {fromSavings && (
              <p className="mt-1 text-xs font-normal text-sea-ink-soft">
                Uses the savings envelope. Does not count toward the spending
                plan.
              </p>
            )}
          </div>
          <Switch
            id="quick-add-claim-from-savings"
            checked={fromSavings}
            onCheckedChange={onFromSavings}
          />
        </div>
      )}
    </>
  )
}

export function QuickAddSheet({
  initial,
  categories,
  accounts,
  debts = [],
  incomeSources = [],
  recents = [],
  expenseTemplates,
  expenseAliases,
  expenseRules = [],
  paydayDay,
  categoryUsage,
  defaultExpenseAccountId,
  defaultTransferFromAccountId,
  defaultTransferToAccountId,
  usdRate,
  reconcileNote,
  autoSaveRateForSource,
  resolveAccountId,
  error,
  onClose,
  onSave,
  onDelete,
}: QuickAddSheetProps) {
  const isEditing = initial.transactionId !== undefined
  // Archived accounts only resolve names, except the ones an edited
  // transaction already uses, which stay selectable so it keeps them.
  const pickerAccounts = accounts.filter(
    (account) =>
      !account.archived ||
      (isEditing &&
        (account.id === initial.accountId ||
          account.id === initial.toAccountId)),
  )
  const defaultMwkAccountId =
    pickerAccounts.find(
      (account) =>
        account.id === defaultExpenseAccountId && account.currency === 'MWK',
    )?.id ??
    pickerAccounts.find(
      (account) => !account.archived && account.currency === 'MWK',
    )?.id ??
    ''
  const initialAccountId =
    initial.accountId ??
    (initial.mode === 'transfer'
      ? defaultTransferFromAccountId
      : initial.mode === 'claim'
        ? isEditing
          ? ''
          : defaultMwkAccountId
        : defaultExpenseAccountId)
  const initialAmountCurrency =
    initial.autoSave === true || initial.mode === 'claim'
      ? 'MWK'
      : (initial.amountCurrency ??
        accounts.find((account) => account.id === initialAccountId)?.currency ??
        'MWK')
  const initialUsdRate = initial.fxRate ?? usdRate
  const initialAmountIsNative =
    initial.amountCurrency !== undefined &&
    initial.autoSave !== true &&
    initial.mode !== 'claim'
  const [mode, setMode] = useState<TxnType>(initial.mode)
  const [digits, setDigits] = useState(() =>
    initial.amount
      ? amountToDigits(
          initialAmountIsNative
            ? initial.amount
            : initialAmountCurrency === 'USD'
              ? mwkToCurrency(initial.amount, 'USD', initialUsdRate)
              : initial.amount,
        )
      : '',
  )
  const [categoryId, setCategoryId] = useState(
    initial.categoryId ?? firstExpenseCategoryKey(categories),
  )
  const [accountId, setAccountId] = useState(initialAccountId)
  const [toAccountId, setToAccountId] = useState(
    initial.toAccountId ?? defaultTransferToAccountId,
  )
  const initialIncomeSourceId =
    initial.sourceId ||
    (!isEditing && initial.mode === 'income'
      ? defaultIncomeSourceId(incomeSources)
      : '')
  const archivedIncomeSourceId =
    initial.mode === 'income' &&
    initial.sourceId &&
    !incomeSources.some((source) => source.id === initial.sourceId)
      ? initial.sourceId
      : undefined
  const [sourceId, setSourceId] = useState(initialIncomeSourceId)
  const [suggestion, setSuggestion] = useState<ExpenseTarget | null>(
    initial.suggestedCategoryId && initial.payee && initial.accountId
      ? {
          categoryId: initial.suggestedCategoryId,
          accountId: initial.accountId,
          payee: initial.payee,
        }
      : null,
  )
  const [payee, setPayee] = useState(() => {
    if (initial.payee) return initial.payee
    if (initial.mode !== 'income') return ''
    return (
      incomeSources.find((source) => source.id === initialIncomeSourceId)
        ?.name ?? ''
    )
  })
  const [items, setItems] = useState(initial.items ?? '')
  const [note, setNote] = useState(initial.note ?? '')
  const [excludeFromBudget, setExcludeFromBudget] = useState(
    initial.excludeFromBudget ?? false,
  )
  const [fromSavings, setFromSavings] = useState(initial.fromSavings ?? false)
  const activeDebts = debts.filter((debt) => !debt.archived)
  const [debtId, setDebtId] = useState(initial.debtId ?? '')
  const [creatingNewDebt, setCreatingNewDebt] = useState(
    () =>
      !isEditing &&
      (Boolean(initial.newDebtName) ||
        (initial.mode === 'claim' &&
          !initial.debtId &&
          activeDebts.length === 0)),
  )
  const [newDebtName, setNewDebtName] = useState(initial.newDebtName ?? '')
  const [restoreArchivedDebt, setRestoreArchivedDebt] = useState(
    initial.restoreArchivedDebt ?? false,
  )
  const [claimAction, setClaimAction] = useState<ClaimAction>(
    initial.claimAction ??
      defaultClaimAction(
        debts.find((debt) => debt.id === initial.debtId)?.balance ?? 0,
      ),
  )
  const [adjustPolarity, setAdjustPolarity] = useState<AdjustPolarity>(
    initial.adjustPolarity ?? 'toward_owed_to_you',
  )
  const [occurredAt, setOccurredAt] = useState(initial.occurredAt ?? 0)
  const [text, setText] = useState('')
  const [textFailure, setTextFailure] = useState<string | null>(null)
  const [textCheck, setTextCheck] = useState<TextCheck | null>(null)
  const isAutoSave = initial.autoSave === true
  const fromAccount = accounts.find((account) => account.id === accountId)
  const toAccount = accounts.find((account) => account.id === toAccountId)
  const amountCurrency: Account['currency'] = isAutoSave
    ? 'MWK'
    : mode === 'claim'
      ? 'MWK'
      : (fromAccount?.currency ?? textCheck?.amount?.currency ?? 'MWK')
  const conversionRate = initial.fxRate ?? usdRate
  const openFields = TEXT_FIELDS[mode].filter(
    (field) =>
      textCheck?.open.includes(field) &&
      // An adjustment has no account to choose.
      !(
        field === 'account' &&
        mode === 'claim' &&
        claimForbidsAccount(claimAction)
      ),
  )
  const needsCheck: ReadonlySet<DraftField> = new Set(openFields)
  // The keypad holds a sum like "1200+350*2"; everything downstream uses its
  // result. Negative, unworkable (÷ 0) or oversized results can't be saved.
  const calculated = evaluateExpression(digits)
  const amountIsValid =
    calculated !== null &&
    calculated >= 0 &&
    calculated <= MAX_CALCULATOR_AMOUNT
  const amount = amountIsValid ? calculated : 0
  let amountMwk = amount
  if (amount > 0 && amountCurrency === 'USD' && conversionRate > 0) {
    try {
      amountMwk = currencyToMwk(amount, 'USD', conversionRate)
    } catch {
      amountMwk = 0
    }
  }
  const autoSaveRate = autoSaveRateForSource(
    mode === 'income' ? sourceId || undefined : undefined,
  )
  // Income into an investment account adds no spendable cash to save from.
  const proposesSave = !fromAccount || isSpendableAccount(fromAccount)
  const templatesEnabled = import.meta.env.VITE_QUICK_ADD_TEMPLATES !== 'false'
  const shortcutsEnabled =
    templatesEnabled &&
    expenseAliases &&
    expenseTemplates &&
    (expenseAliases.length || expenseTemplates.length)
  const canSuggest =
    templatesEnabled &&
    expenseTemplates !== undefined &&
    mode === 'expense' &&
    !isEditing &&
    !isAutoSave
  // Only on a blank new entry. Prefilled ones already have their details.
  const textEntryEnabled =
    import.meta.env.VITE_QUICK_ADD_TEXT !== 'false' &&
    !isEditing &&
    !isAutoSave &&
    !initial.reconcile &&
    initial.amount === undefined &&
    !initial.accountId &&
    !initial.debtId
  const textClaim = textCheck?.type === 'claim'
  const useTemplates = canSuggest && digits !== ''
  const contextual =
    canSuggest &&
    occurredAt &&
    import.meta.env.VITE_QUICK_ADD_CONTEXT !== 'false'
      ? contextualTemplates(expenseTemplates, occurredAt, paydayDay)
      : null
  const candidates: ExpenseChip[] = useTemplates
    ? rankExpenseTemplates(
        contextual ?? expenseTemplates,
        amount,
        amountCurrency,
        accounts,
      )
    : contextual
      ? contextual.map((template) => ({
          payee: template.payee,
          accountId: template.accountId,
          categoryId: template.categoryId,
          amount: template.amounts[0].amount,
          amountCurrency: accounts.find((a) => a.id === template.accountId)
            ?.currency,
        }))
      : visibleRecents(recents, categories)
  const preferencesEnabled =
    templatesEnabled && import.meta.env.VITE_QUICK_ADD_PREFERENCES !== 'false'
  const rules = preferencesEnabled ? expenseRules : []
  const sheetRecents: ExpenseChip[] = []
  for (const candidate of candidates) {
    const chip = correctedTarget(candidate, rules)
    if (
      !sheetRecents.some(
        (item) => expenseTargetKey(item) === expenseTargetKey(chip),
      )
    )
      sheetRecents.push(chip)
    if (sheetRecents.length === ONE_TAP_RECENTS_LIMIT) break
  }
  const selectedDebt = creatingNewDebt
    ? undefined
    : debts.find((debt) => debt.id === debtId)
  const pickerDebts = debts.filter(
    (debt) => !debt.archived || debt.id === (initial.debtId ?? debtId),
  )
  const mwkAccounts = pickerAccounts.filter(
    (account) => account.currency === 'MWK',
  )
  const claimHidesAccount = mode === 'claim' && claimForbidsAccount(claimAction)
  const trimmedNewDebtName = newDebtName.trim()
  const newDebtHasActiveDuplicate =
    creatingNewDebt &&
    trimmedNewDebtName.length > 0 &&
    activeDebts.some(
      (debt) => debt.name.toLowerCase() === trimmedNewDebtName.toLowerCase(),
    )
  const claimBaseBalance = (() => {
    if (creatingNewDebt) return 0
    if (!selectedDebt) return 0
    if (isEditing && initial.claimAction && initial.amount) {
      return (
        selectedDebt.balance -
        claimBalanceDelta({
          action: initial.claimAction,
          amount: initial.amount,
          adjustPolarity: initial.adjustPolarity,
        })
      )
    }
    return selectedDebt.balance
  })()
  const nextClaimBalance =
    mode === 'claim' && (selectedDebt || creatingNewDebt)
      ? amountMwk > 0
        ? balanceAfterReplacement(
            selectedDebt ? selectedDebt.balance : 0,
            {
              action: claimAction,
              amount: amountMwk,
              adjustPolarity:
                claimAction === 'adjust' ? adjustPolarity : undefined,
            },
            isEditing && initial.claimAction && selectedDebt
              ? {
                  action: initial.claimAction,
                  amount: initial.amount ?? 0,
                  adjustPolarity: initial.adjustPolarity,
                }
              : undefined,
          )
        : claimBaseBalance
      : null
  const claimTargetName = creatingNewDebt
    ? trimmedNewDebtName || undefined
    : selectedDebt?.name
  const claimPreview =
    mode === 'claim' &&
    !needsCheck.has('claimAction') &&
    nextClaimBalance !== null &&
    (selectedDebt || trimmedNewDebtName.length > 0)
      ? describeMovementPreview({
          currentBalance: claimBaseBalance,
          nextBalance: nextClaimBalance,
          action: claimAction,
          amount: amountMwk,
          debtName: claimTargetName,
          formatAmount: formatK,
        })
      : null
  // The server rejects transfers that round to $0.00 on the USD side.
  const transferTooSmallForUsd =
    mode === 'transfer' &&
    toAccount?.currency === 'USD' &&
    amountMwk > 0 &&
    conversionRate > 0 &&
    usdLegAmount(amountMwk, conversionRate) === null
  const claimTargetValid = creatingNewDebt
    ? trimmedNewDebtName.length > 0 && !newDebtHasActiveDuplicate
    : Boolean(debtId)
  const canSave =
    openFields.length === 0 &&
    amount > 0 &&
    amountMwk > 0 &&
    (amountCurrency !== 'USD' || conversionRate > 0) &&
    !transferTooSmallForUsd &&
    (isAutoSave ||
      (mode === 'claim'
        ? claimTargetValid
        : Boolean(accountId) &&
          (mode !== 'transfer' || accountId !== toAccountId)))

  function retargetAmount(previousAccountId: string, nextAccountId: string) {
    const previous = accounts.find(
      (account) => account.id === previousAccountId,
    )
    const next = accounts.find((account) => account.id === nextAccountId)
    if (!previous || !next || previous.currency === next.currency) return
    setDigits((current) => {
      const parsed = evaluateExpression(current) ?? 0
      if (parsed <= 0 || parsed > MAX_CALCULATOR_AMOUNT) return current
      if (conversionRate <= 0) return current
      try {
        const mwk = currencyToMwk(parsed, previous.currency, conversionRate)
        return amountToDigits(mwkToCurrency(mwk, next.currency, conversionRate))
      } catch {
        return current
      }
    })
  }

  /** Closes checked fields. `next` is what the amount is now entered in. */
  function settle(
    fields: DraftField[],
    next?: { currency: Account['currency'] | undefined },
  ) {
    if (!textCheck) return
    const open = new Set(textCheck.open)
    for (const field of fields) open.delete(field)
    let { amount: typedAmount } = textCheck
    if (next && typedAmount) {
      const carried = carryTextAmount(typedAmount, next.currency)
      typedAmount = carried.amount
      setDigits(carried.digits)
      if (carried.clashes) open.add('currency')
      else open.delete('currency')
    }
    setTextCheck({ ...textCheck, open: [...open], amount: typedAmount })
  }

  function currencyOf(id: string) {
    return accounts.find((account) => account.id === id)?.currency
  }

  function selectAccount(nextAccountId: string) {
    if (!textCheck?.amount) retargetAmount(accountId, nextAccountId)
    settle(['account'], { currency: currencyOf(nextAccountId) })
    setAccountId(nextAccountId)
  }

  /** An amount entered by hand is in the currency shown above it. */
  function settleAmountByHand(next: string) {
    if (!textCheck || next === digits) return
    const shown = needsCheck.has('currency') || mode === 'claim'
    setTextCheck({
      ...textCheck,
      open: textCheck.open.filter(
        (field) => field !== 'amount' && field !== 'currency',
      ),
      amount:
        mode === 'claim' || !fromAccount
          ? {
              digits: next,
              currency: shown ? amountCurrency : textCheck.amount?.currency,
            }
          : undefined,
    })
  }

  function appendDigits(value: string) {
    settleAmountByHand(appendCalculatorKey(digits, value))
    setDigits((current) => appendCalculatorKey(current, value))
  }

  /** Collapses a sum into its result, if that result is a usable amount. */
  function commitExpression() {
    setDigits((current) => {
      if (!hasOperator(current)) return current
      const result = evaluateExpression(current)
      return result === null || result < 0 || result > MAX_CALCULATOR_AMOUNT
        ? current
        : amountToDigits(result)
    })
  }

  const clearHold = useRef<{ timer?: number; cleared: boolean }>({
    cleared: false,
  })

  function startBackspaceHold() {
    clearHold.current.cleared = false
    clearHold.current.timer = window.setTimeout(() => {
      clearHold.current.cleared = true
      settleAmountByHand('')
      setDigits('')
    }, 500)
  }

  function cancelBackspaceHold() {
    window.clearTimeout(clearHold.current.timer)
  }

  function backspace() {
    // A long press already cleared everything; skip the click that follows.
    if (clearHold.current.cleared) {
      clearHold.current.cleared = false
      return
    }
    settleAmountByHand(digits.slice(0, -1))
    setDigits((current) => current.slice(0, -1))
  }

  function save() {
    if (!canSave) return
    if (isAutoSave) {
      onSave({
        transactionId: initial.transactionId,
        type: 'allocation',
        amount: amountMwk,
        payee: initial.payee ?? 'Auto-save',
        note: note.trim() || undefined,
        occurredAt,
      })
      return
    }
    const resolvedClaimAccountId =
      mode === 'claim' && (claimHidesAccount || !accountId)
        ? undefined
        : accountId
    onSave({
      transactionId: initial.transactionId,
      type: mode,
      suggestedCategoryId:
        mode === 'expense' &&
        suggestion &&
        suggestion.accountId === accountId &&
        normalizeAlias(payee) === normalizeAlias(suggestion.payee)
          ? suggestion.categoryId
          : undefined,
      amount: amountMwk,
      categoryId: mode !== 'expense' ? undefined : categoryId,
      accountId: resolvedClaimAccountId,
      toAccountId: mode !== 'transfer' ? undefined : toAccountId,
      payee:
        mode === 'claim'
          ? (claimTargetName ?? (payee.trim() || 'Debt'))
          : mode === 'transfer'
            ? 'Transfer'
            : payee.trim() ||
              (mode === 'income'
                ? 'Income'
                : (resolveCategory(categories, categoryId)?.name ?? 'Expense')),
      sourceId: mode === 'income' ? sourceId || undefined : undefined,
      items: mode === 'expense' && items.trim() ? items.trim() : undefined,
      note: note.trim() || undefined,
      occurredAt,
      excludeFromBudget: mode === 'expense' && excludeFromBudget,
      reconcile: initial.reconcile,
      fromSavings:
        ((mode === 'expense' || mode === 'transfer') && fromSavings) ||
        (mode === 'claim' &&
          fromSavings &&
          claimAllowsFromSavings(claimAction, Boolean(resolvedClaimAccountId)))
          ? true
          : undefined,
      debtId: mode === 'claim' && !creatingNewDebt ? debtId : undefined,
      newDebtName:
        mode === 'claim' && creatingNewDebt ? trimmedNewDebtName : undefined,
      restoreArchivedDebt:
        mode === 'claim' && !creatingNewDebt && restoreArchivedDebt
          ? true
          : undefined,
      claimAction: mode === 'claim' ? claimAction : undefined,
      adjustPolarity:
        mode === 'claim' && claimAction === 'adjust'
          ? adjustPolarity
          : undefined,
    })
  }

  const dialogRef = useRef<HTMLDivElement>(null)
  // After a fill, move on to the first open question, or to the save button.
  // It also closes the phone keyboard, which would cover the form.
  const filledAt = useRef(0)
  const [fillCount, setFillCount] = useState(0)
  useEffect(() => {
    if (fillCount === 0) return
    const next =
      dialogRef.current?.querySelector<HTMLElement>('[data-text-check]') ??
      dialogRef.current?.querySelector<HTMLElement>('[data-save]:enabled') ??
      dialogRef.current
    next?.focus({ preventScroll: true })
  }, [fillCount])

  const amountDisplay = formatAmountDigitsDisplay(digits, amountCurrency)
  const isExpression = hasOperator(digits)
  // Read from the form, so it stays right after edits.
  const accountName = fromAccount?.name
  const textSummary = [
    textCheck &&
      !needsCheck.has('date') &&
      transactionDayLabel(occurredAt, textCheck.readAt),
    mode === 'transfer'
      ? [accountName, toAccount?.name].filter(Boolean).join(' → ')
      : mode === 'claim' && !accountId && !needsCheck.has('account')
        ? 'Balance only'
        : accountName,
    // Last, because a long name is cut short.
    mode === 'expense' || mode === 'income'
      ? payee.trim()
      : mode === 'claim'
        ? claimTargetName
        : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const expressionPreview =
    calculated === null
      ? "Can't divide by 0"
      : calculated > MAX_CALCULATOR_AMOUNT
        ? 'Too large'
        : calculated < 0
          ? `= −${formatEnteredAmount(-calculated, amountCurrency)}`
          : `= ${formatEnteredAmount(calculated, amountCurrency)}`
  const saveLabel = isEditing
    ? 'Save changes'
    : openFields.length > 0
      ? checkSentence(openFields)
      : mode === 'expense'
        ? `Log expense${amount ? ` — ${formatEnteredAmount(amount, amountCurrency)}` : ''}`
        : mode === 'income'
          ? `Log income${amount ? ` — ${formatEnteredAmount(amount, amountCurrency)}` : ''}`
          : mode === 'claim'
            ? `${claimPreview?.verb ?? claimActionLabel(claimAction)}${amount ? ` — ${formatEnteredAmount(amount, amountCurrency)}` : ''}`
            : `Move${amount ? ` ${formatEnteredAmount(amount, amountCurrency)}` : ''}`

  // Optional fields behind "More details", summarised while collapsed.
  const defaultPayee =
    mode === 'income'
      ? (incomeSources.find((source) => source.id === sourceId)?.name ??
        'Income')
      : resolveCategory(categories, categoryId)?.name
  const detailSummary = [
    (mode === 'expense' || mode === 'income') &&
      payee.trim() &&
      payee.trim().toLowerCase() !== defaultPayee?.toLowerCase() &&
      payee.trim(),
    mode === 'expense' && items.trim() && 'Items',
    (mode === 'expense' || mode === 'transfer') &&
      fromSavings &&
      'From savings',
    mode === 'expense' && !fromSavings && excludeFromBudget && 'Excluded',
    occurredAt !== 0 &&
      new Date(occurredAt).toDateString() !== new Date().toDateString() &&
      formatTransactionDate(occurredAt),
    note.trim() && 'Note',
  ].filter(
    (part): part is string => typeof part === 'string' && part.length > 0,
  )
  const [showDetails, setShowDetails] = useState(
    () => isEditing && detailSummary.length > 0,
  )
  const [detailsError, setDetailsError] = useState(error)
  if (error !== detailsError) {
    setDetailsError(error)
    if (error && /date|note|payee|item|saving|budget/i.test(error)) {
      setShowDetails(true)
    }
  }
  const detailsOpen = isAutoSave || showDetails

  function applyTarget(target: ExpenseTarget) {
    const nextAccountId = resolveAccountId(target.accountId)
    settle(['category', 'account'], { currency: currencyOf(nextAccountId) })
    fillTarget(target, nextAccountId)
  }

  function fillTarget(target: ExpenseTarget, nextAccountId: string) {
    setSuggestion(preferencesEnabled ? target : null)
    setCategoryId(target.categoryId)
    setAccountId(nextAccountId)
    setPayee(target.payee)
  }

  function selectRecent(recent: ExpenseChip) {
    if ('amount' in recent) {
      // This amount replaces the typed one.
      setTextCheck(
        textCheck && {
          ...textCheck,
          open: textCheck.open.filter((field) => field === 'date'),
          amount: undefined,
        },
      )
      const nextAccountId = resolveAccountId(recent.accountId)
      const nextAccount = accounts.find(
        (account) => account.id === nextAccountId,
      )
      const display = recentDisplayAmount(recent, nextAccount, conversionRate)
      setDigits(amountToDigits(display.amount))
      fillTarget(recent, nextAccountId)
      return
    }
    applyTarget(recent)
  }

  /** Fills the form from the typed text. Nothing is saved. */
  function fillFromText() {
    const now = Date.now()
    const result = parseTextEntry(text, {
      now,
      requestId: createRequestId(),
      accounts: pickerAccounts,
      categories,
      aliases: templatesEnabled ? expenseAliases : [],
      templates: templatesEnabled ? expenseTemplates : [],
      rules,
      incomeSources,
      debts: activeDebts,
    })
    if (!result.ok) {
      setTextFailure(textEntryFailures[result.reason])
      return
    }
    const { draft, typed } = result
    const open = draft.unresolved
    setTextFailure(null)
    const typedDigits = amountToDigits(draft.amount ?? 0)
    const clashes = open.includes('currency')
    setTextCheck({
      type: draft.type,
      open,
      typed,
      amount:
        typedDigits && (draft.currency || !clashes)
          ? { digits: typedDigits, currency: draft.currency }
          : undefined,
      note: draft.note,
      readAt: now,
    })
    setMode(draft.type)
    // Digits are read in the account's currency, so withhold any others.
    setDigits(clashes ? '' : typedDigits)
    setOccurredAt(draft.occurredAt ?? now)
    setNote((current) =>
      draft.note || current === textCheck?.note ? (draft.note ?? '') : current,
    )
    setAccountId(('accountId' in draft && draft.accountId) || '')
    setSuggestion(null)
    if (draft.type === 'expense') {
      setPayee(draft.payee ?? '')
      setCategoryId(draft.categoryId ?? '')
      if (
        preferencesEnabled &&
        draft.suggestedCategoryId &&
        draft.accountId &&
        draft.payee
      ) {
        setSuggestion({
          categoryId: draft.suggestedCategoryId,
          accountId: draft.accountId,
          payee: draft.payee,
        })
      }
    } else if (draft.type === 'income') {
      setPayee(draft.payee ?? '')
      setSourceId(draft.sourceId ?? '')
    } else if (draft.type === 'transfer') {
      setToAccountId(draft.toAccountId ?? '')
    } else if (draft.type === 'claim') {
      setDebtId(draft.debtId ?? '')
      setCreatingNewDebt(false)
      setNewDebtName(draft.newDebtName ?? '')
      setRestoreArchivedDebt(false)
      setClaimAction(draft.claimAction ?? 'give')
      if (draft.claimAction !== 'give') setFromSavings(false)
    }
    if (open.includes('date')) setShowDetails(true)
    filledAt.current = performance.now()
    setFillCount((current) => current + 1)
  }

  /** Moves to a field that still needs an answer. */
  function goToField(field: DraftField) {
    if (field === 'amount' || field === 'currency') {
      dialogRef.current?.focus()
      return
    }
    if (field === 'date') flushSync(() => setShowDetails(true))
    const target = dialogRef.current?.querySelector(`#quick-add-${field}`)
    target?.scrollIntoView({ block: 'center' })
    target?.querySelector('button')?.focus({ preventScroll: true })
  }

  function switchMode(nextMode: TxnType) {
    setSuggestion(null)
    // An account the text left open stays open in the new mode.
    const nextAccountId = needsCheck.has('account')
      ? ''
      : nextMode === 'transfer'
        ? defaultTransferFromAccountId
        : nextMode === 'claim'
          ? defaultMwkAccountId
          : mode === 'transfer' || mode === 'claim'
            ? defaultExpenseAccountId
            : accountId
    if (!textCheck?.amount) retargetAmount(accountId, nextAccountId)
    settle([], {
      currency: nextMode === 'claim' ? 'MWK' : currencyOf(nextAccountId),
    })
    setMode(nextMode)
    if (nextMode === 'transfer') {
      setAccountId(nextAccountId)
      setToAccountId(defaultTransferToAccountId)
    } else if (mode === 'transfer' || nextMode === 'claim') {
      setAccountId(nextAccountId)
    }
    if (nextMode === 'claim') {
      if (!debtId && !creatingNewDebt && !textCheck?.open.includes('debt')) {
        if (activeDebts[0]) {
          setDebtId(activeDebts[0].id)
          setRestoreArchivedDebt(false)
          setClaimAction(defaultClaimAction(activeDebts[0].balance))
        } else {
          setCreatingNewDebt(true)
          setClaimAction('give')
        }
      }
    }
    if (nextMode === 'income' && !sourceId && !isEditing) {
      setSourceId(defaultIncomeSourceId(incomeSources))
    }
  }

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target
    // Nested pickers are portalled outside this sheet. Enter there should
    // select a category or date without also saving the transaction.
    if (
      event.defaultPrevented ||
      !(target instanceof Node) ||
      !dialogRef.current?.contains(target)
    )
      return
    if (
      event.key === 'Enter' &&
      target instanceof Element &&
      target.closest('button')
    )
      return
    const inField =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    if (inField) {
      if (event.key === 'Enter') {
        event.preventDefault()
        if (target.id !== TEXT_ENTRY_ID) save()
        // Enter that picks a keyboard suggestion is not a submit.
        else if (!event.isComposing) fillFromText()
      }
      return
    }
    if (/^\d$/.test(event.key)) {
      event.preventDefault()
      appendDigits(event.key)
    } else if (event.key === '.' || event.key === ',') {
      event.preventDefault()
      appendDigits('.')
    } else if (isCalculatorOperator(event.key)) {
      event.preventDefault()
      appendDigits(event.key)
    } else if (event.key === 'Backspace') {
      event.preventDefault()
      settleAmountByHand(digits.slice(0, -1))
      setDigits((current) => current.slice(0, -1))
    } else if (event.key === 'Delete') {
      event.preventDefault()
      settleAmountByHand('')
      setDigits('')
    } else if (event.key === '=') {
      event.preventDefault()
      commitExpression()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (hasOperator(digits)) commitExpression()
      else save()
    }
  })

  useEffect(() => {
    const hold = clearHold.current
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      window.clearTimeout(hold.timer)
    }
  }, [])

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <DialogContent
        ref={dialogRef}
        onOpenAutoFocus={(event) => {
          // Start on the sheet so digits and Enter work immediately. Tab
          // then moves to the mode switch and its native button actions.
          event.preventDefault()
          dialogRef.current?.focus({ preventScroll: true })
        }}
        sheet
        className="sm:max-w-md md:max-w-[46rem]"
        bodyClassName="isolate scroll-pt-20 scroll-pb-24 gap-0 overflow-x-hidden pt-0"
      >
        <DialogTitle className="sr-only">
          {isAutoSave
            ? 'Edit auto-save'
            : isEditing
              ? 'Edit transaction'
              : 'Log a transaction'}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {isAutoSave
            ? 'Change the auto-save amount or date. Account balances stay put.'
            : isEditing
              ? 'Update the transaction details.'
              : 'Enter an amount and optional transaction details.'}
        </DialogDescription>
        <div className="glass-dock sticky top-0 z-10 -mx-(--dialog-p) border-b border-(--line) px-(--dialog-p) py-2.5 sm:py-4">
          {isAutoSave || (isEditing && initial.mode === 'claim') ? (
            <p className="mr-11 flex min-h-11 items-center text-lg leading-tight font-bold text-sea-ink sm:min-h-10">
              {isAutoSave
                ? 'Auto-save → Savings'
                : selectedDebt
                  ? `Debt · ${selectedDebt.name}`
                  : claimActionLabel(claimAction)}
            </p>
          ) : (
            <ModeSwitch
              modes={
                isEditing
                  ? ['expense', 'income', 'transfer']
                  : ['expense', 'income', 'transfer', 'claim']
              }
              mode={mode}
              onSelect={switchMode}
            />
          )}
        </div>
        <div className="grid min-w-0 items-start md:grid-cols-2 md:gap-6">
          <div className="min-w-0 md:top-20 md:[@media(min-height:42rem)]:sticky">
            {textEntryEnabled && (
              <TextEntry
                value={text}
                onChange={setText}
                onFill={fillFromText}
                failure={textFailure}
                summary={textCheck && textSummary}
                checks={openFields.map((field) => ({
                  field,
                  typed: textCheck?.typed[field],
                }))}
                hint={
                  needsCheck.has('currency')
                    ? `Enter the amount in ${amountCurrency}${mode === 'claim' ? '' : ', or choose another account'}.`
                    : undefined
                }
                onCheck={goToField}
              />
            )}
            <div className="mt-3 flex min-h-24 min-w-0 flex-col items-center justify-center rounded-[20px] border border-white/15 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--water-light)_24%,transparent),transparent_75%),linear-gradient(140deg,var(--ground-a),var(--ground-b))] px-3 py-3 text-center text-white shadow-[inset_0_1px_0_#ffffff26] md:mt-5 md:min-h-28">
              <p className="text-sm font-semibold text-white/85">
                Amount ({amountCurrency})
              </p>
              <p
                aria-live="polite"
                aria-atomic="true"
                className={`mt-1 max-w-full font-bold leading-tight tracking-tight wrap-anywhere tabular-nums ${isExpression || amountDisplay.length > 13 ? 'text-2xl' : amountDisplay.length > 9 ? 'text-3xl' : 'text-[2.5rem]'} ${digits ? '' : 'text-white/60'}`}
              >
                {amountDisplay}
              </p>
              {isExpression && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!amountIsValid}
                  className={`mt-1 text-lg font-bold tabular-nums hover:bg-white/10 hover:text-white disabled:opacity-100 ${amountIsValid ? 'text-(--water-foam)' : 'text-[color-mix(in_oklab,var(--coral),white_60%)]'}`}
                  onClick={commitExpression}
                >
                  {expressionPreview}
                </Button>
              )}
              {mode === 'transfer' &&
              fromAccount &&
              toAccount &&
              fromAccount.currency !== toAccount.currency &&
              conversionRate > 0 &&
              amountMwk > 0 ? (
                <p className="mt-1 text-sm text-white/85">
                  {formatTransferLeg(
                    fromAccount,
                    amountMwk,
                    conversionRate,
                    '−',
                  )}
                  {' → '}
                  {formatTransferLeg(toAccount, amountMwk, conversionRate, '+')}
                  <span className="mt-0.5 block text-xs">
                    at K{conversionRate.toLocaleString('en-US')}/$
                  </span>
                </p>
              ) : null}
              {initial.reconcile && (
                <Badge variant="destructive" className="mt-1">
                  {reconcileNote}
                </Badge>
              )}
            </div>
            <div className="mt-3 grid min-w-0 grid-cols-4 gap-2">
              {KEYPAD_KEYS.map((key) =>
                key === 'backspace' ? (
                  <Button
                    key={key}
                    type="button"
                    aria-label="Delete digit (hold to clear)"
                    variant="ghost"
                    className={cn(KEYPAD_KEY_CLASS, 'select-none')}
                    onPointerDown={startBackspaceHold}
                    onPointerUp={cancelBackspaceHold}
                    onPointerLeave={cancelBackspaceHold}
                    onPointerCancel={cancelBackspaceHold}
                    onContextMenu={(event) => event.preventDefault()}
                    onClick={backspace}
                  >
                    <Delete className="size-5" />
                  </Button>
                ) : (
                  <Button
                    key={key}
                    type="button"
                    variant="ghost"
                    aria-label={KEY_LABELS[key]?.name}
                    className={cn(
                      KEYPAD_KEY_CLASS,
                      OPERATOR_KEYS.has(key) &&
                        'border-lagoon-deep/15 bg-lagoon/20 text-2xl text-lagoon-deep hover:bg-lagoon/30 hover:text-lagoon-deep active:bg-lagoon/40',
                    )}
                    onClick={() => appendDigits(key)}
                  >
                    {KEY_LABELS[key]?.symbol ?? key}
                  </Button>
                ),
              )}
            </div>
          </div>
          <div className="min-w-0">
            {!isAutoSave && mode === 'expense' && (
              <>
                {!isEditing &&
                  (sheetRecents.length > 0 || Boolean(shortcutsEnabled)) && (
                    <div className="mt-5 min-w-0">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="field-label">
                          {contextual && !useTemplates
                            ? suggestionHeading(occurredAt)
                            : useTemplates
                              ? 'Suggested expenses'
                              : 'One-tap recents'}
                        </p>
                        {shortcutsEnabled ? (
                          <ExpenseShortcuts
                            aliases={expenseAliases}
                            rules={rules}
                            templates={expenseTemplates}
                            accounts={accounts}
                            categories={categories}
                            currency={digits ? amountCurrency : undefined}
                            onApply={applyTarget}
                          />
                        ) : null}
                      </div>
                      <RecentChips
                        recents={sheetRecents}
                        categories={categories}
                        accounts={accounts}
                        usdRate={usdRate}
                        onSelect={selectRecent}
                      />
                    </div>
                  )}
                {!isEditing && rules.length > 0 && (
                  <ExpensePreferences
                    rules={rules}
                    accounts={accounts}
                    categories={categories}
                  />
                )}
                <div id="quick-add-category" className="mt-5 min-w-0">
                  <p className="field-label mb-2">
                    Category
                    <CheckMark show={needsCheck.has('category')} />
                  </p>
                  <CategoryPicker
                    categories={categories}
                    usage={categoryUsage}
                    value={categoryId}
                    onChange={(key) => {
                      setCategoryId(key)
                      settle(['category'])
                    }}
                  />
                </div>
              </>
            )}
            {!isAutoSave && mode === 'transfer' && (
              <>
                <AccountPicker
                  id="quick-add-account"
                  label={
                    <>
                      From account
                      <CheckMark show={needsCheck.has('account')} />
                    </>
                  }
                  accounts={pickerAccounts}
                  selected={accountId}
                  onSelect={selectAccount}
                  includeAll
                />
                <AccountPicker
                  id="quick-add-toAccount"
                  label={
                    <>
                      To account
                      <CheckMark show={needsCheck.has('toAccount')} />
                    </>
                  }
                  accounts={pickerAccounts}
                  selected={toAccountId}
                  onSelect={(id) => {
                    setToAccountId(id)
                    settle(['toAccount'])
                  }}
                  includeAll
                />
              </>
            )}
            {!isAutoSave && mode !== 'transfer' && mode !== 'claim' && (
              <AccountPicker
                id="quick-add-account"
                label={
                  <>
                    {mode === 'income' ? 'Into account' : 'From account'}
                    <CheckMark show={needsCheck.has('account')} />
                  </>
                }
                accounts={pickerAccounts}
                selected={accountId}
                onSelect={selectAccount}
                includeAll={mode === 'income'}
              />
            )}
            {!isAutoSave && mode === 'claim' && (
              <ClaimFields
                debts={pickerDebts}
                allDebts={debts}
                mwkAccounts={mwkAccounts}
                debtId={debtId}
                creatingNew={creatingNewDebt}
                newDebtName={newDebtName}
                restoreArchivedDebt={restoreArchivedDebt}
                claimAction={claimAction}
                adjustPolarity={adjustPolarity}
                accountId={accountId}
                fromSavings={fromSavings}
                needsCheck={needsCheck}
                lockDebt={isEditing}
                baseBalance={claimBaseBalance}
                previewSummary={claimPreview?.summary ?? null}
                hasAmount={amountMwk > 0}
                onSelectDebt={(id) => {
                  setCreatingNewDebt(false)
                  setNewDebtName('')
                  setRestoreArchivedDebt(false)
                  setDebtId(id)
                  settle(['debt'])
                  const debt = debts.find((item) => item.id === id)
                  // The text already said who gave, or that it is unclear.
                  if (debt && !isEditing && !textClaim) {
                    setClaimAction(defaultClaimAction(debt.balance))
                  }
                }}
                onStartCreate={() => {
                  setCreatingNewDebt(true)
                  setDebtId('')
                  setRestoreArchivedDebt(false)
                  settle(['debt'])
                }}
                onNewDebtName={setNewDebtName}
                onRestoreArchived={(archivedDebt) => {
                  setCreatingNewDebt(false)
                  setNewDebtName('')
                  setDebtId(archivedDebt.id)
                  setRestoreArchivedDebt(true)
                  if (!isEditing && !textClaim) {
                    setClaimAction(defaultClaimAction(archivedDebt.balance))
                  }
                }}
                onClaimAction={(nextAction) => {
                  setClaimAction(nextAction)
                  settle(['claimAction'])
                  if (nextAction !== 'give') {
                    setFromSavings(false)
                  }
                }}
                onAdjustPolarity={setAdjustPolarity}
                onAccountId={(nextAccountId) => {
                  setAccountId(nextAccountId)
                  settle(['account'])
                  if (!nextAccountId) {
                    setFromSavings(false)
                  }
                }}
                onFromSavings={setFromSavings}
              />
            )}
            {!isAutoSave &&
              mode === 'income' &&
              (incomeSources.length > 0 || archivedIncomeSourceId) && (
                <fieldset id="quick-add-incomeSource" className="mt-5">
                  <legend className="field-label mb-2">
                    Income source
                    <CheckMark show={needsCheck.has('incomeSource')} />
                  </legend>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="chip"
                      size="chip"
                      aria-pressed={
                        !sourceId && !needsCheck.has('incomeSource')
                      }
                      onClick={() => {
                        // Start an unassigned income without retaining the source
                        // description that was selected before this action.
                        // A name the user typed is not a source description.
                        if (!needsCheck.has('incomeSource')) setPayee('')
                        settle(['incomeSource'])
                        setSourceId('')
                      }}
                    >
                      Unassigned
                    </Button>
                    {archivedIncomeSourceId && (
                      <Button
                        type="button"
                        variant="chip"
                        size="chip"
                        disabled
                        aria-pressed={sourceId === archivedIncomeSourceId}
                        title="This source is archived and will remain linked unless you choose another source."
                        className="max-w-full"
                      >
                        <span className="truncate">Archived source</span>
                      </Button>
                    )}
                    {incomeSources.map((source) => (
                      <Button
                        key={source.id}
                        type="button"
                        variant="chip"
                        size="chip"
                        aria-pressed={sourceId === source.id}
                        className="max-w-full"
                        onClick={() => {
                          const previous = incomeSources.find(
                            (item) => item.id === sourceId,
                          )
                          setSourceId(source.id)
                          settle(['incomeSource'])
                          if (
                            !payee.trim() ||
                            payee.trim().toLowerCase() ===
                              previous?.name.toLowerCase()
                          ) {
                            setPayee(source.name)
                          }
                        }}
                      >
                        <span className="truncate">{source.name}</span>
                      </Button>
                    ))}
                  </div>
                </fieldset>
              )}
            {!isAutoSave && mode === 'income' && !isEditing && proposesSave && (
              <div className="mt-5 flex items-center gap-2.5 rounded-xl bg-palm/10 px-3.5 py-3">
                <PiggyBank className="size-4 shrink-0 text-palm" />
                <p className="text-[0.82rem] font-semibold text-sea-ink">
                  Auto-save {Math.round(autoSaveRate * 100)}% — Misi will
                  propose{' '}
                  <span className="tabular-nums">
                    {formatK(Math.round(amountMwk * autoSaveRate))}
                  </span>{' '}
                  → Savings.
                </p>
              </div>
            )}
            {!isAutoSave && (
              <Button
                type="button"
                variant="ghost"
                aria-expanded={detailsOpen}
                aria-controls="quick-add-details"
                className="group mt-4 h-11 w-full min-w-0 justify-between rounded-xl px-3 sm:h-10"
                onClick={() => setShowDetails((current) => !current)}
              >
                <span className="shrink-0">More details</span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {!detailsOpen && detailSummary.length > 0 && (
                    <span className="truncate text-xs font-semibold">
                      {detailSummary.join(' · ')}
                    </span>
                  )}
                  <ChevronDown className="size-4 transition-transform group-aria-expanded:rotate-180" />
                </span>
              </Button>
            )}
            {detailsOpen && (
              <div id="quick-add-details" className="min-w-0">
                {!isAutoSave && mode === 'transfer' && (
                  <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-(--line) px-4 py-3">
                    <div className="min-w-0">
                      <Label
                        htmlFor="quick-add-from-savings"
                        className="font-bold text-sea-ink"
                      >
                        From savings
                      </Label>
                      {fromSavings && (
                        <p className="mt-1 text-xs font-normal text-sea-ink-soft">
                          Sweeps earmarked savings into the destination account.
                        </p>
                      )}
                    </div>
                    <Switch
                      id="quick-add-from-savings"
                      checked={fromSavings}
                      onCheckedChange={setFromSavings}
                    />
                  </div>
                )}
                {!isAutoSave && mode !== 'transfer' && mode !== 'claim' && (
                  <div className="mt-5">
                    <Label htmlFor="quick-add-payee" className="mb-2">
                      {mode === 'income' ? 'From' : 'Payee'}
                    </Label>
                    <Input
                      id="quick-add-payee"
                      className="px-4 py-2.5 font-semibold placeholder:font-normal"
                      placeholder={
                        mode === 'income' ? 'e.g. Salary' : 'e.g. Chipiku'
                      }
                      value={payee}
                      onChange={(event) => setPayee(event.target.value)}
                    />
                  </div>
                )}
                {!isAutoSave && mode === 'expense' && (
                  <div className="mt-4">
                    <Label htmlFor="quick-add-items" className="sr-only">
                      Items
                    </Label>
                    <Input
                      id="quick-add-items"
                      className="px-4 py-2.5 font-semibold placeholder:font-normal"
                      placeholder="Items — milk, bread… (optional)"
                      value={items}
                      onChange={(event) => setItems(event.target.value)}
                    />
                    <p className="mt-1.5 text-[0.72rem] text-sea-ink-soft italic">
                      Items answer 'how much on milk?' later.
                    </p>
                  </div>
                )}
                {!isAutoSave && mode === 'expense' && (
                  <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-(--line) px-4 py-3">
                    <div className="min-w-0">
                      <Label
                        htmlFor="quick-add-pay-from-savings"
                        className="font-bold text-sea-ink"
                      >
                        Pay from savings
                      </Label>
                      {fromSavings && (
                        <p className="mt-1 text-xs font-normal text-sea-ink-soft">
                          Won't count against this cycle's budget. The savings
                          envelope covers it.
                        </p>
                      )}
                    </div>
                    <Switch
                      id="quick-add-pay-from-savings"
                      checked={fromSavings}
                      onCheckedChange={setFromSavings}
                    />
                  </div>
                )}
                {!isAutoSave && mode === 'expense' && !fromSavings && (
                  <Button
                    type="button"
                    variant="chip"
                    aria-pressed={excludeFromBudget}
                    className="mt-4 h-auto w-full min-w-0 justify-start whitespace-normal rounded-2xl px-4 py-3 text-left"
                    onClick={() => setExcludeFromBudget((current) => !current)}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-5 shrink-0 items-center justify-center rounded-md border border-(--line) bg-(--card-solid) text-xs font-black text-lagoon-deep"
                    >
                      {excludeFromBudget ? '✓' : ''}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-bold text-sea-ink">
                        Exclude from spending plan
                      </span>
                      <span className="block text-xs font-normal text-sea-ink-soft">
                        Keep the transaction in your records without counting it
                        toward this cycle's budget.
                      </span>
                    </span>
                  </Button>
                )}
                <div id="quick-add-date" className="mt-5 flex min-w-0 gap-2.5">
                  <TransactionDatePicker
                    occurredAt={occurredAt}
                    needsCheck={needsCheck.has('date')}
                    onChange={(next) => {
                      setOccurredAt(next)
                      settle(['date'])
                    }}
                  />
                  <Label htmlFor="quick-add-note" className="sr-only">
                    Note
                  </Label>
                  <Input
                    id="quick-add-note"
                    className="min-w-0 flex-1 px-4 py-2.5 font-semibold placeholder:font-normal"
                    placeholder="Note (optional)"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
        <DialogFooter
          sticky
          className="mt-5 flex-col sm:flex-col md:flex-row-reverse md:flex-wrap md:items-center md:justify-start"
        >
          {error && (
            <p
              role="alert"
              className="w-full rounded-xl bg-coral/8 px-4 py-3 text-sm font-semibold text-coral-deep"
            >
              {error}
            </p>
          )}
          <Button
            type="button"
            data-save=""
            disabled={!canSave}
            onKeyDown={(event) => {
              // The Enter that filled the form, held or pressed twice, must
              // not also save it.
              const sinceFill = event.timeStamp - filledAt.current
              if (event.key === 'Enter' && (event.repeat || sinceFill < 500))
                event.preventDefault()
            }}
            size="lg"
            className="h-auto w-full max-w-full px-4 py-3 text-balance whitespace-normal shadow-sm disabled:opacity-45 md:w-auto md:min-w-48"
            onClick={save}
          >
            {saveLabel}
          </Button>
          {isEditing && onDelete && (
            <Button
              type="button"
              variant="ghost"
              className="h-auto w-full py-2.5 text-coral-deep hover:bg-coral/10 hover:text-coral-deep md:mr-auto md:w-auto"
              onClick={onDelete}
            >
              <Trash2 className="size-4" />
              Delete transaction
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
