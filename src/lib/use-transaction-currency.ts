import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useSyncExternalStore } from 'react'

import { api } from '../../convex/_generated/api'
import { roundMoney } from '../../shared/fx'
import { formatK, formatUsd } from '#/lib/app-data'

import type { MoneyCurrency } from '../../shared/fx'

/** Which currency transaction lists show amounts in. Account balances always
 * stay in their own currency. Kept per device, like the theme. */
const STORAGE_KEY = 'misi-transaction-currency'
const changeEvent = 'misi-transaction-currency-change'

function readCurrency(): MoneyCurrency {
  return localStorage.getItem(STORAGE_KEY) === 'USD' ? 'USD' : 'MWK'
}

export function setTransactionCurrency(currency: MoneyCurrency) {
  if (currency === 'USD') localStorage.setItem(STORAGE_KEY, currency)
  else localStorage.removeItem(STORAGE_KEY)
  window.dispatchEvent(new Event(changeEvent))
}

function subscribe(onStoreChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY) onStoreChange()
  }
  window.addEventListener(changeEvent, onStoreChange)
  window.addEventListener('storage', handleStorage)
  return () => {
    window.removeEventListener(changeEvent, onStoreChange)
    window.removeEventListener('storage', handleStorage)
  }
}

export function useTransactionCurrency() {
  return useSyncExternalStore(
    subscribe,
    readCurrency,
    (): MoneyCurrency => 'MWK',
  )
}

export interface TransactionMoney {
  /** What amounts actually show in: kwacha when no usable rate is set. */
  currency: MoneyCurrency
  /** A stored kwacha amount in the display currency. A USD transaction
   * converts at the rate it was recorded with, so it shows what was entered;
   * anything else uses the current rate. */
  convert: (mwkAmount: number, fxRate?: number) => number
  /** Formats a value already in the display currency. */
  format: (value: number) => string
}

export function useTransactionMoney(): TransactionMoney {
  const preferred = useTransactionCurrency()
  const { data } = useQuery(convexQuery(api.misi.bootstrap, {}))
  const usdRate = data?.settings?.usdRate
  const currency = usdRate && usdRate > 0 ? preferred : 'MWK'

  return useMemo<TransactionMoney>(
    () => ({
      currency,
      convert: (mwkAmount, fxRate) =>
        currency === 'USD' && usdRate
          ? roundMoney(mwkAmount / (fxRate ?? usdRate))
          : mwkAmount,
      format: currency === 'USD' ? formatUsd : formatK,
    }),
    [currency, usdRate],
  )
}

/** Formats kwacha totals (budget, summary tiles) at the current rate when
 * dollars are chosen; undefined in kwacha, so each view keeps its own style. */
export function useTotalMoneyFormat() {
  const money = useTransactionMoney()
  if (money.currency !== 'USD') return undefined
  return (kwacha: number) => money.format(money.convert(kwacha))
}

/** Formats kwacha figures in the chosen currency, falling back to kwacha. */
export function useMoneyFormat() {
  return useTotalMoneyFormat() ?? formatK
}
