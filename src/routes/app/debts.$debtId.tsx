import { convexQuery } from '@convex-dev/react-query'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import {
  Archive,
  ArchiveRestore,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  CircleCheck,
  Merge,
  Pencil,
  Plus,
  ReceiptText,
  Scale,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { api } from '../../../convex/_generated/api'
import {
  claimActionLabel,
  claimAdjustDetail,
  debtBalanceSide,
  defaultClaimAction,
  formatDebtBalancePhrase,
  roundDebtMoney,
} from '../../../shared/claim'
import { AppProviders } from '#/components/app/app-providers'
import { QuickAddSheet } from '#/components/app/quick-add'
import { TransactionDeleteDialog } from '#/components/app/transactions-card'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Bead, PebbleRow } from '#/components/debts/glass-list'
import { GlassLayer } from '#/components/liquid-glass/glass-layer'
import { Button } from '#/components/ui/button'
import { Card } from '#/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  canDeleteTransaction,
  canMutateTransaction,
  mapAccount,
  resolveQuickAddDefaults,
} from '#/lib/app-data'
import { resolveCategoryColor, resolveCategoryIcon } from '#/lib/categories'
import {
  useMoneyFormat,
  useTransactionMoney,
} from '#/lib/use-transaction-currency'
import { mapDebt } from '#/lib/debts'
import { formatAmountInput, parseAmount } from '#/lib/onboarding-data'
import { errorMessage } from '#/lib/error-message'
import { useQuickAddSheet } from '#/lib/use-quick-add-sheet'

import type { Id } from '../../../convex/_generated/dataModel'
import type { Account, ClaimAction, Txn } from '#/lib/app-data'
import type { Category } from '#/lib/categories'
import type { GlassOptics } from '#/components/liquid-glass/glass-layer'

type OpeningSide = 'you_owe' | 'owed_to_you'

interface DebtMovementTxn extends Txn {
  claimAction: ClaimAction
  balanceAfter: number
}

const bootstrapQuery = convexQuery(api.misi.bootstrap, {})

/** Deep-water glass for the small pill back to the list. */
const BACK_GLASS: GlassOptics = {
  dark: { tintColor: 'var(--water-deep)' },
  inner: 0.3,
  shadow: 0.5,
}

const transactionDayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Africa/Blantyre',
})

export const Route = createFileRoute('/app/debts/$debtId')({
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(bootstrapQuery)
    if (data === null || !data.settings?.onboardedAt) {
      throw redirect({ to: '/onboarding' })
    }
    try {
      await context.queryClient.ensureQueryData(
        convexQuery(api.misi.getDebt, {
          debtId: params.debtId as Id<'debts'>,
        }),
      )
    } catch {
      throw redirect({ to: '/app/debts' })
    }
  },
  component: DebtDetailPage,
})

function transactionDayLabel(occurredAt: number) {
  return transactionDayFormat.format(new Date(occurredAt))
}

/** One option in the "Manage" card: icon, plain label and a short hint. */
function ManageAction({
  icon: Icon,
  label,
  hint,
  disabled,
  title,
  onClick,
}: {
  icon: typeof Pencil
  label: string
  hint: string
  disabled?: boolean
  title?: string
  onClick: () => void
}) {
  return (
    <li title={title}>
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        className="h-auto w-full justify-start gap-3 rounded-2xl px-2 py-2.5 text-left font-normal whitespace-normal hover:bg-(--link-bg-hover)"
        onClick={onClick}
      >
        <Bead color="var(--lagoon)">
          <Icon className="size-[1.125rem]" />
        </Bead>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-sea-ink">{label}</span>
          <span className="block text-[0.8rem] text-sea-ink-soft">{hint}</span>
        </span>
      </Button>
    </li>
  )
}

function DebtDetailPage() {
  const { debtId } = Route.useParams()
  const money = useMoneyFormat()
  const transactionMoney = useTransactionMoney()
  const queryClient = useQueryClient()
  const { data } = useSuspenseQuery(bootstrapQuery)
  const { data: detail } = useSuspenseQuery(
    convexQuery(api.misi.getDebt, { debtId: debtId as Id<'debts'> }),
  )
  const updateDebt = useMutation(api.misi.updateDebt)
  const archiveDebt = useMutation(api.misi.archiveDebt)
  const restoreDebt = useMutation(api.misi.restoreDebt)
  const mergeDebt = useMutation(api.misi.mergeDebt)
  const navigate = useNavigate()
  const [editorOpen, setEditorOpen] = useState(false)
  const [name, setName] = useState(detail.name)
  const [opening, setOpening] = useState(
    formatAmountInput(String(Math.abs(detail.openingBalance))),
  )
  const [openingSide, setOpeningSide] = useState<OpeningSide>(
    detail.openingBalance > 0 ? 'owed_to_you' : 'you_owe',
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Txn | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState<string | null>(null)

  const debt = mapDebt(detail)
  const accounts = useMemo<Account[]>(
    () => (data?.accounts ?? []).map(mapAccount),
    [data?.accounts],
  )
  const categories = useMemo<Category[]>(
    () =>
      (data?.categories ?? []).map((category) => ({
        id: category._id,
        key: category.key,
        name: category.name,
        icon: resolveCategoryIcon(category.icon),
        color: resolveCategoryColor(category.color),
        budgetGroup: category.budgetGroup,
        isSystem: category.isSystem,
        archived: category.archivedAt !== undefined,
      })),
    [data?.categories],
  )
  const debts = (data?.debts ?? []).map(mapDebt)
  const mergeTargets = debt.archived
    ? []
    : debts.filter((item) => item.id !== debt.id && !item.archived)
  const mergeTarget = mergeTargets.find((item) => item.id === mergeTargetId)
  const recents = data?.oneTapRecents ?? []
  const transactions = useMemo<DebtMovementTxn[]>(
    () =>
      detail.movements.map((transaction) => ({
        id: transaction._id,
        type: transaction.type,
        amount: transaction.amount,
        payee: transaction.payee,
        accountId: transaction.accountId,
        debtId: transaction.debtId,
        claimAction: transaction.claimAction,
        adjustPolarity: transaction.adjustPolarity,
        walletId: transaction.walletId,
        note: transaction.note,
        occurredAt: transaction.occurredAt,
        day: transactionDayLabel(transaction.occurredAt),
        balanceAfter: transaction.balanceAfter,
      })),
    [detail.movements],
  )

  const defaultExpenseAccountId = resolveQuickAddDefaults(
    accounts,
    data?.settings,
  ).expense
  const {
    sheet,
    error: quickAddError,
    openSheet,
    closeSheet,
    saveTransaction,
    deleteTransaction,
    resolveAccountId,
    autoSaveRateForSource,
  } = useQuickAddSheet({
    accounts,
    incomePlans: data?.cycleIncomePlans ?? [],
    defaultSavingsRate: data?.settings?.defaultSavingsRate ?? 0,
    defaultExpenseAccountId,
  })

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: bootstrapQuery.queryKey }),
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.misi.getDebt, {
          debtId: debtId as Id<'debts'>,
        }).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: convexQuery(api.misi.listDebts, {}).queryKey,
      }),
    ])
  }

  const parsedOpening = parseAmount(opening)

  async function saveEdits() {
    if (saving) return
    setError(null)
    setSaving(true)
    try {
      const signedOpening =
        parsedOpening === 0
          ? 0
          : openingSide === 'you_owe'
            ? -parsedOpening
            : parsedOpening
      await updateDebt({
        debtId: debt.id as Id<'debts'>,
        name,
        ...(debt.archived ? {} : { openingBalance: signedOpening }),
      })
      await invalidate()
      setEditorOpen(false)
      toast.success('Debt updated')
    } catch (caught) {
      setError(errorMessage(caught, 'Unable to update debt'))
    } finally {
      setSaving(false)
    }
  }

  async function archive() {
    try {
      await archiveDebt({ debtId: debt.id as Id<'debts'> })
      await invalidate()
      toast.success('Debt archived')
    } catch (caught) {
      toast.error(errorMessage(caught, 'Unable to archive debt'))
    }
  }

  async function restore() {
    try {
      await restoreDebt({ debtId: debt.id as Id<'debts'> })
      await invalidate()
      toast.success('Debt restored')
    } catch (caught) {
      toast.error(errorMessage(caught, 'Unable to restore debt'))
    }
  }

  async function confirmMerge() {
    if (!mergeTarget || merging) return
    setMergeError(null)
    setMerging(true)
    try {
      await mergeDebt({
        sourceId: debt.id as Id<'debts'>,
        targetId: mergeTarget.id as Id<'debts'>,
      })
      // This debt no longer exists, so skip refetching its detail query.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: bootstrapQuery.queryKey }),
        queryClient.invalidateQueries({
          queryKey: convexQuery(api.misi.listDebts, {}).queryKey,
        }),
      ])
      setMergeOpen(false)
      toast.success(`Merged into ${mergeTarget.name}`)
      void navigate({
        to: '/app/debts/$debtId',
        params: { debtId: mergeTarget.id },
      })
    } catch (caught) {
      setMergeError(errorMessage(caught, 'Unable to merge debts'))
    } finally {
      setMerging(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    try {
      const deleted = await deleteTransaction(pendingDelete.id)
      if (deleted) {
        await invalidate()
        setPendingDelete(null)
        toast.success('Transaction deleted')
      }
    } finally {
      setDeleting(false)
    }
  }

  if (!data?.settings) {
    return null
  }

  const side = debtBalanceSide(debt.balance)
  const HeroIcon =
    side === 'you_owe'
      ? ArrowUpRight
      : side === 'owed_to_you'
        ? ArrowDownLeft
        : CircleCheck
  const heroColor =
    side === 'you_owe'
      ? 'var(--coral)'
      : side === 'owed_to_you'
        ? 'var(--palm)'
        : 'var(--lagoon)'
  const heroHeading =
    side === 'you_owe'
      ? 'You owe'
      : side === 'owed_to_you'
        ? 'Owed to you'
        : 'Settled'

  const summaryParts = [
    detail.totalGiven > 0 ? `You gave ${money(detail.totalGiven)}` : null,
    detail.totalReceived > 0
      ? `They gave ${money(detail.totalReceived)}`
      : null,
    debt.openingBalance !== 0
      ? `Started at ${formatDebtBalancePhrase(debt.openingBalance, money)}`
      : null,
  ].filter((part): part is string => part !== null)

  return (
    <AppProviders>
      <main className="page-wrap py-6 sm:py-8">
        <header className="flex flex-col items-start gap-3">
          <Button asChild variant="ghost" size="sm" className="h-10 sm:h-8">
            <Link
              to="/app/debts"
              data-glass-host=""
              className="border border-(--chip-line) bg-(--chip-bg) text-sea-ink!"
            >
              <GlassLayer tint={0.25} optics={BACK_GLASS} />
              <ChevronLeft className="-ml-1 size-4" />
              All debts
            </Link>
          </Button>
          <h1 className="font-display max-w-full text-[1.75rem] font-bold tracking-tight break-words text-sea-ink sm:text-4xl">
            {debt.name}
          </h1>
        </header>

        {/* Hero, then history, in the wide left column from `xl`; the manage
            card runs beside them on the right. Below `xl` it comes last. */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:grid-rows-[auto_1fr] xl:items-start">
          <Card variant="panel" glass className="min-w-0 gap-4 p-5 sm:p-7">
            <div className="flex items-center gap-2">
              <Bead className="size-8" color={heroColor}>
                <HeroIcon className="size-4" />
              </Bead>
              <h2 className="font-semibold">{heroHeading}</h2>
            </div>
            <p className="text-4xl leading-tight font-extrabold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-5xl lg:text-6xl">
              {money(Math.abs(debt.balance))}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="text-sm text-sea-ink-soft tabular-nums">
                {summaryParts.length > 0
                  ? summaryParts.join(' · ')
                  : 'No movements recorded yet'}
              </p>
              {debt.archived ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1 text-[0.8rem] font-bold text-sea-ink shadow-[inset_0_1px_0_var(--inset-glint)]">
                  <Archive className="size-3.5" strokeWidth={2.4} />
                  Archived
                </span>
              ) : (
                debt.balance === 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-lagoon/40 bg-lagoon/22 px-2.5 py-1 text-[0.8rem] font-bold text-sea-ink shadow-[inset_0_1px_0_var(--inset-glint)]">
                    <CircleCheck
                      className="size-3.5 text-lagoon"
                      strokeWidth={2.4}
                    />
                    Settled
                  </span>
                )
              )}
            </div>
            {!debt.archived && (
              <div className="mt-2 flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  size="lg"
                  className="w-full sm:w-fit"
                  onClick={() =>
                    openSheet({
                      mode: 'claim',
                      debtId: debt.id,
                      claimAction: defaultClaimAction(debt.balance),
                    })
                  }
                >
                  <Plus className="size-5" strokeWidth={2.6} />
                  Add movement
                </Button>
                {debt.balance !== 0 && (
                  <Button
                    type="button"
                    size="lg"
                    variant="secondary"
                    className="w-full sm:w-fit"
                    onClick={() =>
                      openSheet({
                        mode: 'claim',
                        debtId: debt.id,
                        amount: Math.abs(debt.balance),
                        claimAction: defaultClaimAction(debt.balance),
                      })
                    }
                  >
                    <CircleCheck className="size-4" />
                    Settle {money(Math.abs(debt.balance))}
                  </Button>
                )}
              </div>
            )}
          </Card>

          <Card variant="panel" className="gap-0 p-4 sm:p-5">
            <h2 className="px-1 text-lg font-bold text-sea-ink">History</h2>
            {transactions.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                <Bead color="var(--lagoon)" className="size-14">
                  <ReceiptText className="size-6" />
                </Bead>
                <p className="font-bold text-sea-ink">Nothing recorded yet</p>
                <p className="max-w-xs text-sm text-sea-ink-soft">
                  {debt.openingBalance !== 0
                    ? `Started at ${formatDebtBalancePhrase(debt.openingBalance, money)}. Movements you log will show here.`
                    : 'Movements you log with this person will show here.'}
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {transactions.map((transaction) => {
                  const account = transaction.accountId
                    ? accounts.find((item) => item.id === transaction.accountId)
                    : undefined
                  const action = transaction.claimAction
                  const title =
                    action === 'adjust'
                      ? (claimAdjustDetail(transaction.adjustPolarity) ??
                        'Adjust')
                      : claimActionLabel(action)
                  const Icon =
                    action === 'give'
                      ? ArrowUpRight
                      : action === 'receive'
                        ? ArrowDownLeft
                        : Scale
                  const beadColor =
                    action === 'give'
                      ? account
                        ? 'var(--coral)'
                        : 'var(--lagoon)'
                      : action === 'receive'
                        ? account
                          ? 'var(--palm)'
                          : 'var(--lagoon)'
                        : 'var(--tide)'
                  const meta = [
                    transaction.day,
                    account ? account.name : 'Balance only',
                    transaction.note?.trim() || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const runningLabel = formatDebtBalancePhrase(
                    transaction.balanceAfter,
                    money,
                  )
                  const content = (
                    <>
                      <Bead color={beadColor}>
                        <Icon className="size-[1.125rem]" />
                      </Bead>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.95rem] font-bold text-sea-ink">
                          {title}
                        </span>
                        <span className="block truncate text-[0.8rem] text-sea-ink-soft">
                          {meta}
                        </span>
                      </span>
                      <span className="max-w-[48%] text-right whitespace-normal [overflow-wrap:anywhere] tabular-nums">
                        <span className="block text-[0.95rem] font-bold text-sea-ink">
                          {transactionMoney.format(
                            transactionMoney.convert(
                              transaction.amount,
                              transaction.fxRate,
                            ),
                          )}
                        </span>
                        <span className="block text-[0.75rem] text-sea-ink-soft">
                          → {runningLabel}
                        </span>
                      </span>
                    </>
                  )
                  return (
                    <PebbleRow key={transaction.id}>
                      {canMutateTransaction(transaction) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          title="Change"
                          className="h-auto min-w-0 flex-1 justify-start gap-3 rounded-[inherit] p-3 text-left font-normal whitespace-normal hover:bg-transparent"
                          onClick={() =>
                            openSheet({
                              transactionId: transaction.id,
                              mode: 'claim',
                              amount: transaction.amount,
                              accountId: transaction.accountId,
                              debtId: transaction.debtId,
                              claimAction: transaction.claimAction,
                              adjustPolarity:
                                transaction.adjustPolarity ===
                                  'toward_owed_to_you' ||
                                transaction.adjustPolarity === 'toward_you_owe'
                                  ? transaction.adjustPolarity
                                  : undefined,
                              note: transaction.note,
                              occurredAt: transaction.occurredAt,
                              fromSavings: transaction.walletId === 'savings',
                            })
                          }
                        >
                          {content}
                        </Button>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-3 p-3">
                          {content}
                        </div>
                      )}
                      {canDeleteTransaction(transaction) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="mr-2 h-10"
                          onClick={() => setPendingDelete(transaction)}
                        >
                          <Trash2 aria-hidden="true" className="sm:hidden" />
                          <span className="max-sm:sr-only">Delete</span>
                        </Button>
                      )}
                    </PebbleRow>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card
            variant="panel"
            glass
            className="gap-0 p-4 sm:p-5 xl:col-start-2 xl:row-span-2 xl:row-start-1"
          >
            <h2 className="px-1 text-lg font-bold text-sea-ink">
              Manage this debt
            </h2>
            <ul className="mt-2 space-y-0.5">
              <ManageAction
                icon={Pencil}
                label="Edit"
                hint={
                  debt.archived
                    ? 'Change the name'
                    : 'Change the name or starting balance'
                }
                onClick={() => {
                  setName(debt.name)
                  setOpening(
                    formatAmountInput(String(Math.abs(debt.openingBalance))),
                  )
                  setOpeningSide(
                    debt.openingBalance > 0 ? 'owed_to_you' : 'you_owe',
                  )
                  setError(null)
                  setEditorOpen(true)
                }}
              />
              {mergeTargets.length > 0 && (
                <ManageAction
                  icon={Merge}
                  label="Merge into another debt"
                  hint="Combine history and net balances into one person"
                  onClick={() => {
                    setMergeTargetId(
                      mergeTargets.length === 1 ? mergeTargets[0].id : '',
                    )
                    setMergeError(null)
                    setMergeOpen(true)
                  }}
                />
              )}
              {debt.archived ? (
                <ManageAction
                  icon={ArchiveRestore}
                  label="Restore"
                  hint="Bring it back to your list"
                  onClick={() => void restore()}
                />
              ) : (
                <ManageAction
                  icon={Archive}
                  label="Archive"
                  hint={
                    debt.balance !== 0
                      ? 'Bring the balance to zero first'
                      : 'Hide it from your list. Its history stays.'
                  }
                  disabled={debt.balance !== 0}
                  title={
                    debt.balance !== 0
                      ? 'Settle or adjust the balance to zero before archiving'
                      : undefined
                  }
                  onClick={() => void archive()}
                />
              )}
            </ul>
          </Card>
        </div>
      </main>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent sheet>
          <DialogHeader>
            <DialogTitle className="break-words">Edit {debt.name}</DialogTitle>
            <DialogDescription>
              {debt.archived
                ? 'Unarchive this debt to change its opening balance.'
                : 'Changing the starting balance updates the current balance.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-debt-name">Name</Label>
              <Input
                id="edit-debt-name"
                className="mt-2"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            {!debt.archived && (
              <>
                <div>
                  <Label htmlFor="edit-debt-opening">Starting balance</Label>
                  <Input
                    id="edit-debt-opening"
                    className="mt-2 h-14 text-xl font-bold tabular-nums md:text-xl"
                    inputMode="decimal"
                    value={opening}
                    onChange={(event) =>
                      setOpening(formatAmountInput(event.target.value))
                    }
                  />
                </div>
                {parsedOpening > 0 && (
                  <fieldset>
                    <legend className="field-label mb-2">
                      Who owed this starting balance?
                    </legend>
                    <ToggleGroup
                      type="single"
                      className="w-full"
                      value={openingSide}
                      aria-label="Who owed this starting balance?"
                      onValueChange={(value) => {
                        if (value === 'you_owe' || value === 'owed_to_you') {
                          setOpeningSide(value)
                        }
                      }}
                    >
                      <ToggleGroupItem
                        value="you_owe"
                        className="h-11 flex-1 px-2"
                      >
                        <ArrowUpRight />
                        You owed
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="owed_to_you"
                        className="h-11 flex-1 px-2"
                      >
                        <ArrowDownLeft />
                        Owed to you
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </fieldset>
                )}
              </>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-coral/8 px-4 py-3 text-sm font-semibold text-coral-deep"
              >
                {error}
              </p>
            )}
          </div>
          <DialogFooter sticky>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void saveEdits()}
            >
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={mergeOpen}
        onOpenChange={(open) => {
          if (!open && !merging) setMergeOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">
              Merge {debt.name} into…
            </AlertDialogTitle>
            <AlertDialogDescription>
              {mergeTarget
                ? `${debt.name}’s movements will move into ${mergeTarget.name}, netting their balances to ${formatDebtBalancePhrase(roundDebtMoney(mergeTarget.balance + debt.balance), money)}. ${debt.name} is then deleted.`
                : `Pick another debt. ${debt.name}’s movements and balance will combine there, and ${debt.name} is then deleted.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div>
            <Label htmlFor="merge-debt-target" className="mb-2">
              Merge into
            </Label>
            <Select
              value={mergeTargetId}
              disabled={merging}
              onValueChange={setMergeTargetId}
            >
              <SelectTrigger id="merge-debt-target" className="w-full">
                <SelectValue placeholder="Choose a debt" />
              </SelectTrigger>
              <SelectContent>
                {mergeTargets.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · {formatDebtBalancePhrase(item.balance, money)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {mergeError && (
            <p
              role="alert"
              className="rounded-xl bg-coral/8 px-4 py-3 text-sm font-semibold text-coral-deep"
            >
              {mergeError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={merging}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              disabled={!mergeTarget || merging}
              onClick={() => void confirmMerge()}
            >
              {merging ? 'Merging…' : 'Merge debts'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {sheet.open && (
        <QuickAddSheet
          initial={sheet.initial}
          categories={categories}
          accounts={accounts}
          debts={debts}
          incomeSources={data.incomeSources.map((source) => ({
            id: source._id,
            name: source.name,
            savingsRate: source.savingsRate,
            isAnchor: source.isAnchor,
          }))}
          paydayDay={data.settings.paydayDay}
          expenseRules={data.expenseRules}
          expenseAliases={data.expenseAliases}
          expenseTemplates={data.expenseTemplates}
          recents={recents}
          defaultExpenseAccountId={defaultExpenseAccountId}
          defaultTransferFromAccountId={defaultExpenseAccountId}
          defaultTransferToAccountId={defaultExpenseAccountId}
          usdRate={data.settings.usdRate}
          reconcileNote="Reconcile"
          autoSaveRateForSource={autoSaveRateForSource}
          resolveAccountId={resolveAccountId}
          error={quickAddError}
          onClose={closeSheet}
          onSave={async (payload) => {
            await saveTransaction(payload)
            await invalidate()
          }}
          onDelete={
            sheet.initial.transactionId
              ? () => {
                  const transaction = transactions.find(
                    (item) => item.id === sheet.initial.transactionId,
                  )
                  if (transaction) setPendingDelete(transaction)
                }
              : undefined
          }
        />
      )}
      <TransactionDeleteDialog
        transaction={pendingDelete}
        error={pendingDelete ? quickAddError : null}
        busy={deleting}
        onCancel={() => {
          if (deleting) return
          setPendingDelete(null)
        }}
        onConfirm={() => void confirmDelete()}
      />
    </AppProviders>
  )
}
