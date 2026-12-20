import { mwkToCurrency } from './fx.ts'
import type { MoneyCurrency } from './fx.ts'

export const ONE_TAP_RECENTS_LIMIT = 3
export const ONE_TAP_RECENTS_WINDOW_MS = 90 * 86_400_000

export type OneTapRecentLog = {
  fxRate?: number
  type: string
  amount: number
  payee: string
  categoryId?: string
  accountId?: string
  occurredAt: number
  adjustment?: boolean
  autoSave?: boolean
}

export type OneTapRecent = {
  amountCurrency?: MoneyCurrency
  payee: string
  amount: number
  categoryId: string
  accountId: string
}

type AmountBucket = {
  amount: number
  count: number
  lastOccurredAt: number
  accountId: string
}

type RecentGroup = {
  occurrences: number[]
  payee: string
  categoryId: string
  count: number
  lastOccurredAt: number
  amounts: Map<number, AmountBucket>
}

export function oneTapRecentKey(
  recent: Pick<OneTapRecent, 'payee' | 'amount' | 'categoryId'>,
) {
  return `${normalizePayee(recent.payee)}\0${recent.amount}\0${recent.categoryId}`
}

type Usage = { count: number; lastOccurredAt: number }

function byUsage(left: Usage, right: Usage) {
  return right.count - left.count || right.lastOccurredAt - left.lastOccurredAt
}

// The original recents combine accounts. Templates keep each account separate
// and compare amounts in its native currency at the time of the expense.
function groupExpenses(
  logs: readonly OneTapRecentLog[],
  sinceOccurredAt?: number,
  activeAccounts?: ReadonlyMap<string, MoneyCurrency>,
) {
  const groups = new Map<string, RecentGroup>()
  for (const log of logs) {
    if (!isEligibleRecentLog(log, sinceOccurredAt)) continue
    const accountId = log.accountId
    if (!accountId) continue
    let amount = log.amount
    if (activeAccounts) {
      const currency = activeAccounts.get(accountId)
      if (!currency) continue
      try {
        amount = mwkToCurrency(amount, currency, log.fxRate)
      } catch {
        // Legacy USD rows without a usable historical rate cannot match.
        continue
      }
      if (!Number.isFinite(amount) || amount <= 0) continue
    }

    const payee = collapseWhitespace(log.payee)
    const categoryId = log.categoryId?.trim() ?? ''
    const key = JSON.stringify([
      normalizePayee(payee),
      categoryId,
      activeAccounts ? accountId : null,
    ])
    let group = groups.get(key)
    if (!group) {
      group = {
        occurrences: [],
        payee,
        categoryId,
        count: 0,
        lastOccurredAt: log.occurredAt,
        amounts: new Map(),
      }
      groups.set(key, group)
    }
    if (activeAccounts) group.occurrences.push(log.occurredAt)
    group.count++
    if (log.occurredAt >= group.lastOccurredAt) {
      group.lastOccurredAt = log.occurredAt
      group.payee = payee
    }

    const bucket = group.amounts.get(amount) ?? {
      amount,
      count: 0,
      lastOccurredAt: log.occurredAt,
      accountId,
    }
    bucket.count++
    if (log.occurredAt >= bucket.lastOccurredAt) {
      bucket.lastOccurredAt = log.occurredAt
      bucket.accountId = accountId
    }
    group.amounts.set(amount, bucket)
  }
  return [...groups.values()].sort(byUsage)
}

export function oneTapRecentsFromLogs(
  logs: readonly OneTapRecentLog[],
  options?: { limit?: number; sinceOccurredAt?: number },
): OneTapRecent[] {
  const limit = options?.limit ?? ONE_TAP_RECENTS_LIMIT
  if (limit <= 0) return []
  return groupExpenses(logs, options?.sinceOccurredAt)
    .slice(0, limit)
    .map(({ payee, categoryId, amounts }) => {
      const usual = [...amounts.values()].sort(byUsage)[0]
      return {
        payee,
        categoryId,
        amount: usual.amount,
        accountId: usual.accountId,
      }
    })
}

export type ExpenseTemplate = Omit<
  OneTapRecent,
  'amount' | 'amountCurrency'
> & {
  occurrences?: number[]
  amounts: Array<Usage & { amount: number }>
}

export function expenseTemplatesFromLogs(
  logs: readonly OneTapRecentLog[],
  activeAccounts: ReadonlyMap<string, MoneyCurrency>,
  sinceOccurredAt?: number,
): ExpenseTemplate[] {
  return groupExpenses(logs, sinceOccurredAt, activeAccounts).map(
    ({ payee, categoryId, amounts, occurrences }) => {
      const buckets = [...amounts.values()].sort(byUsage)
      return {
        payee,
        categoryId,
        accountId: buckets[0].accountId,
        occurrences,
        amounts: buckets.map(({ amount, count, lastOccurredAt }) => ({
          amount,
          count,
          lastOccurredAt,
        })),
      }
    },
  )
}

/** Exact matches come first. Stable ties retain overall frequency and recency. */
export function rankExpenseTemplates(
  templates: readonly ExpenseTemplate[],
  amount: number,
  currency: MoneyCurrency,
  accounts: readonly {
    id: string
    currency: MoneyCurrency
    archived: boolean
  }[],
) {
  const eligible = new Set(
    accounts
      .filter((a) => !a.archived && a.currency === currency)
      .map((a) => a.id),
  )
  return templates
    .filter((t) => eligible.has(t.accountId))
    .map((template) => ({
      template,
      match: template.amounts.find((bucket) => bucket.amount === amount),
    }))
    .sort((a, b) =>
      a.match && b.match
        ? byUsage(a.match, b.match)
        : Number(Boolean(b.match)) - Number(Boolean(a.match)),
    )
    .slice(0, ONE_TAP_RECENTS_LIMIT)
    .map(({ template }) => template)
}

/** Category keys ranked by how often expenses used them, then by recency. */
export function categoryUsageFromLogs(
  logs: readonly OneTapRecentLog[],
): string[] {
  const usage = new Map<string, { count: number; lastOccurredAt: number }>()
  for (const log of logs) {
    const categoryId = log.categoryId?.trim()
    if (log.type !== 'expense' || log.adjustment || log.autoSave) continue
    if (!categoryId) continue
    const existing = usage.get(categoryId)
    usage.set(categoryId, {
      count: (existing?.count ?? 0) + 1,
      lastOccurredAt: Math.max(existing?.lastOccurredAt ?? 0, log.occurredAt),
    })
  }
  return [...usage.entries()]
    .sort(
      ([, left], [, right]) =>
        right.count - left.count || right.lastOccurredAt - left.lastOccurredAt,
    )
    .map(([categoryId]) => categoryId)
}

/**
 * Orders items by their key's rank in `usage` (most used first). Unused items
 * keep their original relative order after the used ones.
 */
export function sortByUsage<T extends { key: string }>(
  items: readonly T[],
  usage: readonly string[],
): T[] {
  const rank = new Map(usage.map((key, index) => [key, index]))
  return items
    .map((item, index) => ({ item, index, rank: rank.get(item.key) }))
    .sort(
      (left, right) =>
        (left.rank ?? Infinity) - (right.rank ?? Infinity) ||
        left.index - right.index,
    )
    .map(({ item }) => item)
}

function isEligibleRecentLog(log: OneTapRecentLog, sinceOccurredAt?: number) {
  if (log.type !== 'expense') return false
  if (log.adjustment || log.autoSave) return false
  if (!Number.isFinite(log.amount) || log.amount <= 0) return false
  if (!collapseWhitespace(log.payee)) return false
  if (!log.categoryId?.trim()) return false
  if (!log.accountId) return false
  if (sinceOccurredAt !== undefined && log.occurredAt < sinceOccurredAt) {
    return false
  }
  return true
}

function collapseWhitespace(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

function normalizePayee(payee: string) {
  return collapseWhitespace(payee).toLowerCase()
}
