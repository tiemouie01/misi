import { useMutation } from 'convex/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { api } from '../../convex/_generated/api'
import { createRequestId } from '../../shared/transaction-draft'
import { addTransactionOptimistically } from '#/lib/optimistic-transactions'

import type { Id } from '../../convex/_generated/dataModel'
import type { Account, QuickAddInitial, QuickAddPayload } from '#/lib/app-data'
import { errorMessage } from '#/lib/error-message'

export const transactionLogged = 'misi:transaction-logged'

interface QuickAddSheetOptions {
  accounts: Account[]
  incomePlans: { sourceId: string; sourceName: string; savingsRate: number }[]
  defaultSavingsRate: number
  defaultExpenseAccountId: string
}

export function useQuickAddSheet({
  accounts,
  incomePlans,
  defaultSavingsRate,
  defaultExpenseAccountId,
}: QuickAddSheetOptions) {
  const addTransaction = useMutation(
    api.misi.addTransaction,
  ).withOptimisticUpdate(addTransactionOptimistically)
  const updateTransaction = useMutation(api.misi.updateTransaction)
  const removeTransaction = useMutation(api.misi.deleteTransaction)
  const [sheet, setSheet] = useState<{
    open: boolean
    initial: QuickAddInitial
  }>({ open: false, initial: { mode: 'expense' } })
  const [error, setError] = useState<string | null>(null)
  // Mirrors sheet.open for async callbacks; only openSheet/closeSheet set it.
  const sheetOpenRef = useRef(false)

  /** Maps an account id to one a new entry may use. Archived accounts are
   * only kept with `keepArchived`, so editing an old transaction leaves its
   * account as it was (the server allows that). */
  const resolveAccountId = useCallback(
    (accountId: string, keepArchived = false) => {
      if (
        accounts.some(
          (account) =>
            account.id === accountId && (keepArchived || !account.archived),
        )
      ) {
        return accountId
      }
      const prototypeNames: Record<string, string> = {
        nbs: 'nbs bank',
        fdh: 'fdh bank',
        airtel: 'airtel money',
        cash: 'cash',
      }
      const expectedName = prototypeNames[accountId]
      return (
        accounts.find(
          (account) =>
            !account.archived && account.name.toLowerCase() === expectedName,
        )?.id ?? defaultExpenseAccountId
      )
    },
    [accounts, defaultExpenseAccountId],
  )

  const autoSaveRateForSource = useCallback(
    (sourceId?: string) => {
      if (!sourceId) return defaultSavingsRate
      return (
        incomePlans.find((candidate) => candidate.sourceId === sourceId)
          ?.savingsRate ?? defaultSavingsRate
      )
    },
    [incomePlans, defaultSavingsRate],
  )

  const resolveIncomeSourceId = useCallback(
    (payload: QuickAddPayload): Id<'incomeSources'> | undefined => {
      if (payload.type !== 'income' || !payload.sourceId) return undefined
      return payload.sourceId as Id<'incomeSources'>
    },
    [],
  )

  const resolveAccountIdRef = useRef(resolveAccountId)
  useEffect(() => {
    resolveAccountIdRef.current = resolveAccountId
  }, [resolveAccountId])

  const openSheet = useCallback((initial: QuickAddInitial) => {
    const isEditing = initial.transactionId !== undefined
    sheetOpenRef.current = true
    setError(null)
    setSheet({
      open: true,
      initial: {
        ...initial,
        requestId: isEditing
          ? undefined
          : (initial.requestId ?? createRequestId()),
        occurredAt: initial.occurredAt ?? Date.now(),
        accountId: initial.accountId
          ? resolveAccountIdRef.current(initial.accountId, isEditing)
          : undefined,
        toAccountId: initial.toAccountId
          ? resolveAccountIdRef.current(initial.toAccountId, isEditing)
          : undefined,
      },
    })
  }, [])

  const closeSheet = useCallback(() => {
    sheetOpenRef.current = false
    setError(null)
    setSheet((current) => ({ ...current, open: false }))
  }, [])

  async function saveTransaction(payload: QuickAddPayload) {
    // Convex resolves a mutation only once every subscribed query (bootstrap,
    // the feed, …) has re-run with it, so waiting to close the sheet makes
    // logging feel sluggish. Close new transactions straight away and bring
    // the sheet back with the error if the save fails.
    const isNew = !payload.transactionId
    // The sheet that called this, so a retry or double submit repeats its ID.
    const requestId = sheet.initial.requestId
    if (isNew && !sheetOpenRef.current) return
    if (isNew) closeSheet()
    else setError(null)
    try {
      if (payload.transactionId) {
        if (payload.occurredAt === undefined) {
          throw new Error('Transaction date is missing')
        }
        if (payload.type === 'allocation') {
          await updateTransaction({
            transactionId: payload.transactionId as Id<'transactions'>,
            type: 'allocation',
            amount: payload.amount,
            payee: payload.payee,
            note: payload.note,
            occurredAt: payload.occurredAt,
          })
        } else {
          await updateTransaction({
            transactionId: payload.transactionId as Id<'transactions'>,
            type: payload.type,
            amount: payload.amount,
            payee: payload.payee,
            categoryId: payload.categoryId,
            accountId: payload.accountId
              ? (payload.accountId as Id<'accounts'>)
              : undefined,
            toAccountId: payload.toAccountId as Id<'accounts'> | undefined,
            debtId: payload.debtId
              ? (payload.debtId as Id<'debts'>)
              : undefined,
            claimAction: payload.claimAction,
            adjustPolarity: payload.adjustPolarity,
            items: payload.items,
            note: payload.note,
            sourceId: resolveIncomeSourceId(payload),
            excludeFromBudget: payload.excludeFromBudget,
            fromSavings: payload.fromSavings,
            occurredAt: payload.occurredAt,
          })
        }
        toast.success('Transaction updated', { id: 'transaction-saved' })
      } else if (payload.type !== 'allocation') {
        await addTransaction({
          requestId,
          suggestedCategoryId: payload.suggestedCategoryId,
          type: payload.type,
          amount: payload.amount,
          payee: payload.payee,
          categoryId: payload.categoryId,
          accountId: payload.accountId
            ? (payload.accountId as Id<'accounts'>)
            : undefined,
          toAccountId: payload.toAccountId as Id<'accounts'> | undefined,
          debtId: payload.debtId ? (payload.debtId as Id<'debts'>) : undefined,
          newDebtName: payload.newDebtName,
          restoreArchivedDebt: payload.restoreArchivedDebt,
          claimAction: payload.claimAction,
          adjustPolarity: payload.adjustPolarity,
          items: payload.items,
          note: payload.note,
          sourceId: resolveIncomeSourceId(payload),
          excludeFromBudget: payload.excludeFromBudget,
          fromSavings: payload.fromSavings,
          occurredAt: payload.occurredAt,
        })
        window.dispatchEvent(
          new CustomEvent(transactionLogged, { detail: payload.type }),
        )
        toast.success('Transaction logged', { id: 'transaction-saved' })
      } else {
        throw new Error(
          'Envelope moves are created from Spendable, not Quick add',
        )
      }
      if (!isNew) closeSheet()
    } catch (caught) {
      const message = errorMessage(
        caught,
        'Unable to save transaction. Check the details and try again.',
      )
      console.error('Unable to save transaction', caught)
      if (!isNew) {
        setError(message)
      } else if (sheetOpenRef.current) {
        // The user already started another entry; don't clobber it.
        toast.error(message)
      } else {
        const { type, ...fields } = payload
        openSheet({ ...fields, mode: type, requestId })
        setError(message)
      }
    }
  }

  async function deleteTransaction(transactionId: string) {
    setError(null)
    try {
      await removeTransaction({
        transactionId: transactionId as Id<'transactions'>,
      })
      closeSheet()
      return true
    } catch (caught) {
      setError(errorMessage(caught, 'Unable to delete transaction. Try again.'))
      console.error('Unable to delete transaction', caught)
      return false
    }
  }

  return {
    sheet,
    error,
    openSheet,
    closeSheet,
    saveTransaction,
    deleteTransaction,
    resolveAccountId,
    autoSaveRateForSource,
  }
}
