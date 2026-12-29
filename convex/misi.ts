/**
 * Public queries and mutations only. Business logic lives in `convex/model/`;
 * keep handlers here thin so the `api.misi.*` paths stay stable while the
 * implementation can move freely.
 */
import { paginationOptsValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'

import {
  isBudgetExpense,
  spentByCategory,
  totalBudgetSpending,
} from '../shared/budget-rollover'
import { resolveSavingsTarget } from '../shared/budget-summary'
import {
  assertDebtOpeningBalanceMutable,
  computeRunningHistory,
  normalizeAdjustPolarity,
  normalizeClaimAction,
  normalizeDebtOpeningBalance,
  roundDebtMoney,
  sortDebtsByBalance,
  summarizeDebtFlows,
} from '../shared/claim'
import { resolveCyclePeriod } from '../shared/cycle-period'
import {
  MAX_ALIAS_LENGTH,
  expenseTargetKey,
  normalizeAlias,
} from '../shared/expense-aliases'
import { CORRECTIONS_REQUIRED } from '../shared/expense-rules'
import { currencyToMwk, roundMoney } from '../shared/fx'
import {
  arrivedAmountForPlan,
  landedAmountForSource,
  summarizeCycleIncome,
} from '../shared/income'
import {
  ONE_TAP_RECENTS_LIMIT,
  ONE_TAP_RECENTS_WINDOW_MS,
  categoryUsageFromLogs,
  expenseTemplatesFromLogs,
  oneTapRecentsFromLogs,
} from '../shared/one-tap-recents'
import { mutation, query } from './_generated/server'
import { requireAuthUser } from './auth'
import { DEFAULT_CATEGORIES } from './categories'
import {
  assertUniqueCategoryName,
  getCategories,
  getCategoriesWithReferences,
  isCategoryReferenced,
  requireOwnedCategory,
  seedDefaultCategoriesForUser,
  validateCategoryColor,
  validateCategoryIcon,
  validateCategoryName,
} from './model/categories'
import {
  insertTransaction,
  invalidateAllCheckpoints,
  latestCheckpoint,
  mergeDebtClaims,
  patchTransaction,
  removeTransaction,
} from './model/checkpoints'
import {
  assertFiniteAmount,
  assertNonnegativeFinite,
  assertPositiveAmount,
  getSettings,
  requireOwnedAccount,
  requireSettings,
} from './model/core'
import {
  assertCategoryPlansFitLimit,
  deleteRecurringCyclePlans,
  ensureCurrentCycle,
  ensureCycleForDate,
  getCycleIncomePlans,
  getLatestCycle,
  isRecurringIncomeSource,
  requireOwnedCycle,
  syncCycleIncomePlans,
  validateCategoryPlans,
  validateCycleIncomePlans,
} from './model/cycles'
import {
  assertUniqueDebtName,
  computeDebtBalanceFromDb,
  getClaimMovements,
  normalizeLegacyDebtMovements,
  presentDebt,
  requireOwnedDebt,
  validateDebtName,
} from './model/debts'
import {
  assertSavingsHasAmount,
  assertSavingsNonNegativeAfterChange,
  computeSavingsBalance,
  isSpendableAccount,
} from './model/savings'
import {
  applyTransactionBalanceTransition,
  recordExpenseCorrection,
  assertHandledIncomeEdit,
  assertMutableUserTransaction,
  assertNoAutoSaveEvent,
  findPostedTransaction,
  recordPostedRequest,
  requireOwnedIncomeTransaction,
  requireOwnedTransaction,
  resolveEnvelopeFields,
  validateTransactionInput,
  withCapturedFxRate,
} from './model/transactions'
import {
  removeAccount as removeAccountForUser,
  requireActiveAccount,
  restoreAccount as restoreAccountForUser,
  updateAccount as updateAccountForUser,
} from './model/accounts'
import { updateSettings as updateSettingsForUser } from './model/settings'
import {
  addOneOffIncome as addOneOffIncomeForUser,
  logInvestmentReturn as logInvestmentReturnForUser,
  removeOneOffIncome as removeOneOffIncomeForUser,
  setIncomeMarkedArrived,
  updateOneOffIncome as updateOneOffIncomeForUser,
} from './model/income'
import {
  createAccount as createAccountForUser,
  onboardingAccount,
  reconcileAccounts,
  reconcileIncomeSources,
  seedData,
  validateIncomeSources,
  validateOnboardingArgs,
} from './model/onboarding'

import type { Doc, Id } from './_generated/dataModel'
import type { MutationCtx } from './_generated/server'
import type { ReadCtx } from './model/core'

const userTransactionType = v.union(
  v.literal('expense'),
  v.literal('income'),
  v.literal('transfer'),
  v.literal('claim'),
)

const transactionType = v.union(
  v.literal('expense'),
  v.literal('income'),
  v.literal('transfer'),
  v.literal('allocation'),
  v.literal('claim'),
)

const claimActionValidator = v.union(
  v.literal('give'),
  v.literal('receive'),
  v.literal('adjust'),
)

const adjustPolarityValidator = v.union(
  v.literal('toward_owed_to_you'),
  v.literal('toward_you_owe'),
)

const accountKind = onboardingAccount.fields.kind

const allocationDirection = v.union(
  v.literal('toSavings'),
  v.literal('toSpending'),
)

/**
 * Every independent read runs in parallel. Convex round-trips are cheap
 * individually, but `bootstrap` is on the critical path of every app route, so
 * a chain of a dozen sequential awaits is latency the user feels on load.
 */
async function loadBootstrapData(
  ctx: ReadCtx,
  userId: string,
  currentCycle: Doc<'cycles'> | null,
) {
  const [
    settings,
    accounts,
    incomeSourceDocs,
    debtDocs,
    categories,
    checkpoint,
    autoSaveEventDocs,
    recentLogDocs,
    expenseAliases,
    rules,
  ] = await Promise.all([
    getSettings(ctx, userId),
    ctx.db
      .query('accounts')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
    ctx.db
      .query('incomeSources')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
    ctx.db
      .query('debts')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
    getCategories(ctx, userId),
    latestCheckpoint(ctx, userId),
    ctx.db
      .query('autoSaveEvents')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect(),
    // One-tap recents only ever come from expenses, so bound this hot-path
    // read to them instead of every transaction in the window.
    ctx.db
      .query('transactions')
      .withIndex('by_user_and_type_and_time', (q) =>
        q
          .eq('userId', userId)
          .eq('type', 'expense')
          .gte('occurredAt', Date.now() - ONE_TAP_RECENTS_WINDOW_MS),
      )
      .collect(),
    ctx.db
      .query('expenseAliases')
      .withIndex('by_user_and_alias', (q) => q.eq('userId', userId))
      .collect(),
    ctx.db
      .query('expenseRules')
      .withIndex('by_user_and_target', (q) => q.eq('userId', userId))
      .collect(),
  ])

  // Recurring sources plus this cycle's one-off lines, so quick-add can link
  // income to either.
  const incomeSources = incomeSourceDocs.filter(
    (source) =>
      source.archivedAt === undefined &&
      (isRecurringIncomeSource(source) ||
        source.oneOffCycleId === currentCycle?._id),
  )

  const [debts, cycleData, savingsBalance] = await Promise.all([
    Promise.all(
      debtDocs.map((debt) => presentDebt(ctx, userId, debt, checkpoint)),
    ).then(sortDebtsByBalance),
    currentCycle
      ? Promise.all([
          ctx.db
            .query('transactions')
            .withIndex('by_user_and_cycle', (q) =>
              q.eq('userId', userId).eq('cycleId', currentCycle._id),
            )
            .collect(),
          ctx.db
            .query('budgets')
            .withIndex('by_user_and_cycle', (q) =>
              q.eq('userId', userId).eq('cycleId', currentCycle._id),
            )
            .collect(),
          getCycleIncomePlans(ctx, userId, currentCycle._id),
        ])
      : Promise.resolve([[], [], []] as [
          Array<Doc<'transactions'>>,
          Array<Doc<'budgets'>>,
          Array<Doc<'cycleIncomePlans'>>,
        ]),
    settings
      ? computeSavingsBalance(ctx, userId, settings, undefined, checkpoint)
      : null,
  ])

  const [transactions, budgets, cycleIncomePlans] = cycleData

  accounts.sort((a, b) => a.sortOrder - b.sortOrder)
  incomeSources.sort(
    (a, b) =>
      Number(!isRecurringIncomeSource(a)) -
        Number(!isRecurringIncomeSource(b)) || a.sortOrder - b.sortOrder,
  )
  transactions.sort((a, b) => b.occurredAt - a.occurredAt)
  const activeAccounts = new Map(
    accounts
      .filter((a) => a.archivedAt === undefined)
      .map((a) => [a._id, a.currency]),
  )
  const activeCategories = new Set(
    categories
      .filter((c) => !c.isSystem && c.archivedAt === undefined)
      .map((c) => c.key),
  )
  const eligibleLogs = recentLogDocs.filter(
    (log) =>
      log.accountId &&
      activeAccounts.has(log.accountId) &&
      log.categoryId &&
      activeCategories.has(log.categoryId.trim()),
  )
  const sinceOccurredAt = Date.now() - ONE_TAP_RECENTS_WINDOW_MS
  const oneTapRecents = oneTapRecentsFromLogs(eligibleLogs, {
    limit: ONE_TAP_RECENTS_LIMIT,
    sinceOccurredAt,
  })
  const handledTransactionIds = new Set(
    autoSaveEventDocs.map((event) => event.transactionId),
  )
  // Auto-save earmarks spendable cash. Income into an account outside free to
  // spend (an investment return) adds none, so it never proposes a save.
  const nonSpendableAccountIds = new Set(
    accounts
      .filter((account) => !isSpendableAccount(account))
      .map((account) => account._id),
  )

  let pendingAutoSave: {
    transactionId: Id<'transactions'>
    amount: number
    sourceName: string
    sourceId?: Id<'incomeSources'>
    savingsRate: number
    occurredAt: number
  } | null = null

  if (settings) {
    for (const pendingIncome of transactions) {
      if (pendingIncome.type !== 'income') continue
      if (pendingIncome.adjustment) continue
      if (handledTransactionIds.has(pendingIncome._id)) continue
      if (
        pendingIncome.accountId &&
        nonSpendableAccountIds.has(pendingIncome.accountId)
      ) {
        continue
      }

      const linkedSource = pendingIncome.sourceId
        ? incomeSourceDocs.find(
            (source) => source._id === pendingIncome.sourceId,
          )
        : undefined
      const cyclePlan = pendingIncome.sourceId
        ? cycleIncomePlans.find(
            (plan) => plan.sourceId === pendingIncome.sourceId,
          )
        : undefined
      const savingsRate =
        cyclePlan?.savingsRate ??
        linkedSource?.savingsRate ??
        settings.defaultSavingsRate

      const amount = Math.round(pendingIncome.amount * savingsRate)
      if (amount <= 0) continue
      pendingAutoSave = {
        transactionId: pendingIncome._id,
        amount,
        sourceName:
          cyclePlan?.sourceName ?? linkedSource?.name ?? pendingIncome.payee,
        sourceId: pendingIncome.sourceId,
        savingsRate,
        occurredAt: pendingIncome.occurredAt,
      }
      break
    }
  }

  return {
    settings,
    accounts,
    currentCycle,
    transactions,
    budgets,
    cycleIncomePlans,
    incomeSources,
    debts,
    categories,
    savingsBalance,
    pendingAutoSave,
    oneTapRecents,
    expenseRules: rules.filter(
      (rule) =>
        rule.count === CORRECTIONS_REQUIRED &&
        activeAccounts.has(rule.accountId) &&
        activeCategories.has(rule.categoryId) &&
        activeCategories.has(rule.suggestedCategoryId),
    ),
    expenseAliases,
    expenseTemplates: expenseTemplatesFromLogs(
      eligibleLogs,
      activeAccounts,
      sinceOccurredAt,
    ),
    categoryUsage: categoryUsageFromLogs(recentLogDocs),
  }
}

export const bootstrap = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    const cycle = await getLatestCycle(ctx, user._id)

    if (!cycle) {
      return null
    }

    return {
      ...(await loadBootstrapData(ctx, user._id, cycle)),
      userName: user.name,
    }
  },
})

/** Newest-first transaction history across every cycle, for the home feed. */
export const listTransactions = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await ctx.db
      .query('transactions')
      .withIndex('by_user_and_time', (q) => q.eq('userId', user._id))
      .order('desc')
      .paginate(args.paginationOpts)
  },
})

export const listCategories = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    return await getCategoriesWithReferences(ctx, user._id)
  },
})

export const createCategory = mutation({
  args: {
    name: v.string(),
    icon: v.string(),
    color: v.string(),
    budgetGroup: v.union(v.literal('needs'), v.literal('wants')),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const name = validateCategoryName(args.name)
    validateCategoryIcon(args.icon)
    validateCategoryColor(args.color)
    await assertUniqueCategoryName(ctx, user._id, name)

    const categories = await getCategories(ctx, user._id)
    const sortOrder =
      categories.reduce(
        (highest, category) => Math.max(highest, category.sortOrder),
        -1,
      ) + 1
    const id = await ctx.db.insert('categories', {
      userId: user._id,
      key: crypto.randomUUID(),
      name,
      icon: args.icon,
      color: args.color,
      budgetGroup: args.budgetGroup,
      sortOrder,
      isSystem: false,
    })
    return await ctx.db.get(id)
  },
})

export const updateCategory = mutation({
  args: {
    id: v.id('categories'),
    name: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    budgetGroup: v.optional(v.union(v.literal('needs'), v.literal('wants'))),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const category = await requireOwnedCategory(ctx, user._id, args.id)

    if (category.isSystem && args.name !== undefined) {
      throw new Error('System categories cannot be renamed')
    }
    const name =
      args.name === undefined ? undefined : validateCategoryName(args.name)
    if (args.icon !== undefined) validateCategoryIcon(args.icon)
    if (args.color !== undefined) validateCategoryColor(args.color)
    if (name !== undefined) {
      await assertUniqueCategoryName(ctx, user._id, name, category._id)
    }

    const patch: {
      name?: string
      icon?: string
      color?: string
      budgetGroup?: 'needs' | 'wants'
    } = {}
    if (name !== undefined) patch.name = name
    if (args.icon !== undefined) patch.icon = args.icon
    if (args.color !== undefined) patch.color = args.color
    if (args.budgetGroup !== undefined) patch.budgetGroup = args.budgetGroup
    await ctx.db.patch(category._id, patch)
    return await ctx.db.get(category._id)
  },
})

export const restoreCategory = mutation({
  args: { id: v.id('categories') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const category = await requireOwnedCategory(ctx, user._id, args.id)
    await assertUniqueCategoryName(ctx, user._id, category.name, category._id)
    await ctx.db.patch(category._id, { archivedAt: undefined })
    return await ctx.db.get(category._id)
  },
})

export const deleteCategory = mutation({
  args: { id: v.id('categories') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const category = await requireOwnedCategory(ctx, user._id, args.id)
    if (category.isSystem) {
      throw new Error('System categories cannot be deleted')
    }

    if (await isCategoryReferenced(ctx, user._id, category.key)) {
      await ctx.db.patch(category._id, { archivedAt: Date.now() })
      return { archived: true }
    }

    await ctx.db.delete(category._id)
    return { archived: false }
  },
})

export const ensureDefaultCategories = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    return await seedDefaultCategoriesForUser(ctx, user._id)
  },
})

export const ensureSeedData = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    const seeded = await seedData(ctx, user._id)
    await ensureCurrentCycle(ctx, user._id)
    return seeded
  },
})

export const onboardingData = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    const settings = await getSettings(ctx, user._id)
    const accounts = await ctx.db
      .query('accounts')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    const incomeSources = (
      await ctx.db
        .query('incomeSources')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect()
    ).filter(
      (source) =>
        source.archivedAt === undefined && isRecurringIncomeSource(source),
    )
    const currentCycle = await getLatestCycle(ctx, user._id)
    const budgets = currentCycle
      ? await ctx.db
          .query('budgets')
          .withIndex('by_user_and_cycle', (q) =>
            q.eq('userId', user._id).eq('cycleId', currentCycle._id),
          )
          .collect()
      : []

    accounts.sort((a, b) => a.sortOrder - b.sortOrder)
    incomeSources.sort((a, b) => a.sortOrder - b.sortOrder)

    return {
      settings,
      accounts,
      incomeSources,
      budgets,
      spendingLimit: currentCycle?.spendingLimit ?? null,
      cycleIncomePlans: currentCycle
        ? await getCycleIncomePlans(ctx, user._id, currentCycle._id)
        : [],
    }
  },
})

export const completeOnboarding = mutation({
  args: {
    usdRate: v.number(),
    defaultSavingsRate: v.number(),
    paydayDay: v.number(),
    savingsOpeningBalance: v.number(),
    spendingLimit: v.number(),
    accounts: v.array(onboardingAccount),
    incomeSources: v.array(
      v.object({
        name: v.string(),
        expectedDayStart: v.number(),
        expectedDayEnd: v.number(),
        expectedAmount: v.number(),
        expectedAmountMax: v.optional(v.number()),
        savingsRate: v.number(),
        isAnchor: v.boolean(),
      }),
    ),
    budgets: v.array(
      v.object({
        categoryId: v.string(),
        plannedAmount: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const existingSettings = await getSettings(ctx, user._id)
    if (existingSettings?.onboardedAt !== undefined) {
      throw new ConvexError("You've already finished setup")
    }

    validateOnboardingArgs(args)
    await seedDefaultCategoriesForUser(ctx, user._id)
    await validateCategoryPlans(ctx, user._id, args.budgets)

    const { accountIds } = await reconcileAccounts(ctx, user._id, args.accounts)

    const accountIdAt = (index: number) =>
      index >= 0 ? accountIds[index] : undefined
    const firstOfKind = (kind: (typeof args.accounts)[number]['kind']) =>
      accountIdAt(args.accounts.findIndex((account) => account.kind === kind))
    const firstAccountId = accountIds[0]
    const defaultExpenseAccountId =
      firstOfKind('mobile') ?? firstOfKind('cash') ?? firstAccountId
    const defaultTransferFromAccountId = firstOfKind('bank') ?? firstAccountId
    const defaultTransferToAccountId =
      firstOfKind('cash') ??
      accountIds.find((id) => id !== defaultTransferFromAccountId) ??
      defaultTransferFromAccountId

    const settingsValue = {
      usdRate: args.usdRate,
      defaultSavingsRate: args.defaultSavingsRate,
      defaultExpenseAccountId,
      defaultTransferFromAccountId,
      defaultTransferToAccountId,
      savingsOpeningBalance: args.savingsOpeningBalance,
      paydayDay: args.paydayDay,
      onboardedAt: Date.now(),
    }
    if (existingSettings) {
      await ctx.db.patch(existingSettings._id, settingsValue)
    } else {
      await ctx.db.insert('settings', { userId: user._id, ...settingsValue })
    }
    await invalidateAllCheckpoints(ctx, user._id)

    const now = Date.now()
    const [latestCycle, startedCycle] = await Promise.all([
      ctx.db
        .query('cycles')
        .withIndex('by_user_and_start', (q) => q.eq('userId', user._id))
        .order('desc')
        .first(),
      getLatestCycle(ctx, user._id),
    ])
    if (latestCycle) {
      const coveringCycle =
        startedCycle && now <= startedCycle.endsAt ? startedCycle : latestCycle
      // Only the existence of a transaction matters, so stop at the first one
      // rather than pulling the whole cycle into memory.
      const firstTransaction = await ctx.db
        .query('transactions')
        .withIndex('by_user_and_cycle', (q) =>
          q.eq('userId', user._id).eq('cycleId', coveringCycle._id),
        )
        .first()
      if (firstTransaction === null) {
        // Re-anchor the empty cycle on the new payday without overlapping
        // the cycles on either side of it.
        const [previousCycle, nextCycle] = await Promise.all([
          ctx.db
            .query('cycles')
            .withIndex('by_user_and_start', (q) =>
              q.eq('userId', user._id).lt('startsAt', now),
            )
            .order('desc')
            .filter((q) =>
              q.and(
                q.neq(q.field('_id'), coveringCycle._id),
                q.lt(q.field('endsAt'), now),
              ),
            )
            .first(),
          ctx.db
            .query('cycles')
            .withIndex('by_user_and_start', (q) =>
              q.eq('userId', user._id).gt('startsAt', now),
            )
            .filter((q) => q.neq(q.field('_id'), coveringCycle._id))
            .first(),
        ])
        const period = resolveCyclePeriod(now, args.paydayDay, previousCycle)
        await ctx.db.patch(coveringCycle._id, {
          ...period,
          endsAt: nextCycle
            ? Math.min(period.endsAt, nextCycle.startsAt - 1)
            : period.endsAt,
        })
      }
      // Budgets attach to the current covering cycle until rollover when it already has transactions.
    }

    await reconcileIncomeSources(ctx, user._id, args.incomeSources)
    const cycle = await ensureCurrentCycle(ctx, user._id)
    await ctx.db.patch(cycle._id, { spendingLimit: args.spendingLimit })

    const existingBudgets = await ctx.db
      .query('budgets')
      .withIndex('by_user_and_cycle', (q) =>
        q.eq('userId', user._id).eq('cycleId', cycle._id),
      )
      .collect()
    const submittedBudgetIds = new Set(
      args.budgets.map((budget) => budget.categoryId),
    )
    const builtInBudgetIds = new Set<string>(
      DEFAULT_CATEGORIES.filter((category) => !category.isSystem).map(
        (category) => category.key,
      ),
    )
    const preservedCustomTotal = existingBudgets
      .filter(
        (budget) =>
          !submittedBudgetIds.has(budget.categoryId) &&
          !builtInBudgetIds.has(budget.categoryId),
      )
      .reduce((sum, budget) => sum + budget.plannedAmount, 0)
    const submittedTotal = args.budgets.reduce(
      (sum, budget) => sum + budget.plannedAmount,
      0,
    )
    if (preservedCustomTotal + submittedTotal > args.spendingLimit) {
      throw new ConvexError(
        'Category plans cannot add up to more than the spending limit',
      )
    }
    for (const budget of existingBudgets) {
      if (
        submittedBudgetIds.has(budget.categoryId) ||
        builtInBudgetIds.has(budget.categoryId)
      ) {
        await ctx.db.delete(budget._id)
      }
    }
    for (const budget of args.budgets) {
      await ctx.db.insert('budgets', {
        userId: user._id,
        cycleId: cycle._id,
        categoryId: budget.categoryId,
        plannedAmount: budget.plannedAmount,
      })
    }

    const markedArrivedAt = await deleteRecurringCyclePlans(
      ctx,
      user._id,
      cycle._id,
    )
    const incomeSources = (
      await ctx.db
        .query('incomeSources')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect()
    ).filter(
      (source) =>
        source.archivedAt === undefined && isRecurringIncomeSource(source),
    )
    for (const source of incomeSources) {
      await ctx.db.insert('cycleIncomePlans', {
        userId: user._id,
        cycleId: cycle._id,
        sourceId: source._id,
        sourceName: source.name,
        expectedDayStart: source.expectedDayStart,
        expectedDayEnd: source.expectedDayEnd,
        expectedAmount: source.expectedAmount,
        expectedAmountMax: source.expectedAmountMax,
        savingsRate: source.savingsRate,
        isAnchor: source.isAnchor,
        markedArrivedAt: markedArrivedAt.get(source._id),
      })
    }
    return { cycleId: cycle._id }
  },
})

export const updateIncomeSources = mutation({
  args: {
    incomeSources: v.array(
      v.object({
        id: v.optional(v.id('incomeSources')),
        name: v.string(),
        expectedDayStart: v.number(),
        expectedDayEnd: v.number(),
        expectedAmount: v.number(),
        expectedAmountMax: v.optional(v.number()),
        savingsRate: v.number(),
        isAnchor: v.boolean(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    validateIncomeSources(args.incomeSources)

    const existingSources = (
      await ctx.db
        .query('incomeSources')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect()
    ).filter(isRecurringIncomeSource)
    const existingById = new Map(
      existingSources.map((source) => [source._id, source]),
    )
    const keptIds = new Set<Id<'incomeSources'>>()

    for (const [sortOrder, input] of args.incomeSources.entries()) {
      const existing = input.id ? existingById.get(input.id) : undefined
      if (input.id && (!existing || existing.userId !== user._id)) {
        throw new Error('Income source not found')
      }
      const values = {
        name: input.name.trim(),
        expectedDayStart: input.expectedDayStart,
        expectedDayEnd: input.expectedDayEnd,
        expectedAmount: input.expectedAmount,
        expectedAmountMax: input.expectedAmountMax,
        savingsRate: input.savingsRate,
        isAnchor: input.isAnchor,
        sortOrder,
        archivedAt: undefined,
      }
      if (existing) {
        await ctx.db.patch(existing._id, values)
        keptIds.add(existing._id)
      } else {
        const id = await ctx.db.insert('incomeSources', {
          userId: user._id,
          ...values,
        })
        keptIds.add(id)
      }
    }

    const referencedIds = new Set<Id<'incomeSources'>>()
    const [transactions, allPlans] = await Promise.all([
      ctx.db
        .query('transactions')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect(),
      ctx.db
        .query('cycleIncomePlans')
        .withIndex('by_user_and_source', (q) => q.eq('userId', user._id))
        .collect(),
    ])
    for (const transaction of transactions) {
      if (transaction.sourceId) referencedIds.add(transaction.sourceId)
    }
    for (const plan of allPlans) referencedIds.add(plan.sourceId)
    for (const source of existingSources) {
      if (keptIds.has(source._id)) continue
      if (referencedIds.has(source._id)) {
        await ctx.db.patch(source._id, { archivedAt: Date.now() })
      } else {
        await ctx.db.delete(source._id)
      }
    }

    const cycle = await ensureCurrentCycle(ctx, user._id)
    const markedArrivedAt = await deleteRecurringCyclePlans(
      ctx,
      user._id,
      cycle._id,
    )
    const activeSources = (
      await ctx.db
        .query('incomeSources')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect()
    )
      .filter(
        (source) =>
          source.archivedAt === undefined && isRecurringIncomeSource(source),
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
    for (const source of activeSources) {
      await ctx.db.insert('cycleIncomePlans', {
        userId: user._id,
        cycleId: cycle._id,
        sourceId: source._id,
        sourceName: source.name,
        expectedDayStart: source.expectedDayStart,
        expectedDayEnd: source.expectedDayEnd,
        expectedAmount: source.expectedAmount,
        expectedAmountMax: source.expectedAmountMax,
        savingsRate: source.savingsRate,
        isAnchor: source.isAnchor,
        markedArrivedAt: markedArrivedAt.get(source._id),
      })
    }
  },
})

export const saveCyclePlan = mutation({
  args: {
    cycleId: v.id('cycles'),
    spendingLimit: v.number(),
    savingsTarget: v.optional(v.union(v.number(), v.null())),
    categoryPlans: v.array(
      v.object({
        categoryId: v.string(),
        plannedAmount: v.number(),
      }),
    ),
    incomePlans: v.optional(
      v.array(
        v.object({
          sourceId: v.id('incomeSources'),
          expectedAmount: v.number(),
          expectedAmountMax: v.optional(v.number()),
          savingsRate: v.number(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const cycle = await requireOwnedCycle(ctx, user._id, args.cycleId)
    if (cycle.endsAt < Date.now()) {
      throw new ConvexError(
        'This cycle has closed, so its plan can no longer be edited',
      )
    }
    assertNonnegativeFinite(args.spendingLimit, 'Spending limit')
    if (typeof args.savingsTarget === 'number') {
      assertNonnegativeFinite(args.savingsTarget, 'Savings target')
    }
    await validateCategoryPlans(ctx, user._id, args.categoryPlans)
    assertCategoryPlansFitLimit(args.categoryPlans, args.spendingLimit)
    if (args.incomePlans !== undefined) {
      await validateCycleIncomePlans(ctx, user._id, args.incomePlans)
    }

    const existingBudgets = await ctx.db
      .query('budgets')
      .withIndex('by_user_and_cycle', (q) =>
        q.eq('userId', user._id).eq('cycleId', cycle._id),
      )
      .collect()
    for (const budget of existingBudgets) {
      await ctx.db.delete(budget._id)
    }
    for (const plan of args.categoryPlans) {
      await ctx.db.insert('budgets', {
        userId: user._id,
        cycleId: cycle._id,
        categoryId: plan.categoryId,
        plannedAmount: plan.plannedAmount,
      })
    }
    const cyclePatch: {
      spendingLimit: number
      savingsTarget?: number
    } = { spendingLimit: args.spendingLimit }
    if (args.savingsTarget === null) {
      cyclePatch.savingsTarget = undefined
    } else if (args.savingsTarget !== undefined) {
      cyclePatch.savingsTarget = args.savingsTarget
    }
    await ctx.db.patch(cycle._id, cyclePatch)

    if (args.incomePlans !== undefined) {
      const markedArrivedAt = await deleteRecurringCyclePlans(
        ctx,
        user._id,
        cycle._id,
      )
      for (const plan of args.incomePlans) {
        const source = await ctx.db.get(plan.sourceId)
        if (
          !source ||
          source.userId !== user._id ||
          source.archivedAt !== undefined
        ) {
          throw new Error('Income source not found')
        }
        await ctx.db.insert('cycleIncomePlans', {
          userId: user._id,
          cycleId: cycle._id,
          sourceId: plan.sourceId,
          sourceName: source.name,
          expectedDayStart: source.expectedDayStart,
          expectedDayEnd: source.expectedDayEnd,
          expectedAmount: plan.expectedAmount,
          expectedAmountMax: plan.expectedAmountMax,
          savingsRate: plan.savingsRate,
          isAnchor: source.isAnchor,
          markedArrivedAt: markedArrivedAt.get(plan.sourceId),
        })
      }
    } else {
      await syncCycleIncomePlans(ctx, user._id, cycle._id)
    }

    return {
      cycleId: cycle._id,
      spendingLimit: args.spendingLimit,
      savingsTarget:
        args.savingsTarget === null
          ? undefined
          : args.savingsTarget !== undefined
            ? args.savingsTarget
            : cycle.savingsTarget,
      categoryPlanCount: args.categoryPlans.length,
      incomePlanCount:
        args.incomePlans?.length ??
        (await getCycleIncomePlans(ctx, user._id, cycle._id)).length,
    }
  },
})

const oneOffIncomeFields = {
  name: v.string(),
  expectedAmount: v.number(),
  expectedDay: v.optional(v.number()),
}

export const addOneOffIncome = mutation({
  args: { cycleId: v.id('cycles'), ...oneOffIncomeFields },
  handler: async (ctx, { cycleId, ...input }) => {
    const user = await requireAuthUser(ctx)
    return await addOneOffIncomeForUser(ctx, user._id, cycleId, input)
  },
})

export const updateOneOffIncome = mutation({
  args: { sourceId: v.id('incomeSources'), ...oneOffIncomeFields },
  handler: async (ctx, { sourceId, ...input }) => {
    const user = await requireAuthUser(ctx)
    await updateOneOffIncomeForUser(ctx, user._id, sourceId, input)
    return null
  },
})

export const removeOneOffIncome = mutation({
  args: { sourceId: v.id('incomeSources') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    await removeOneOffIncomeForUser(ctx, user._id, args.sourceId)
    return null
  },
})

export const setIncomeArrived = mutation({
  args: {
    cycleId: v.id('cycles'),
    sourceId: v.id('incomeSources'),
    arrived: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    await setIncomeMarkedArrived(
      ctx,
      user._id,
      args.cycleId,
      args.sourceId,
      args.arrived,
    )
    return null
  },
})

export const budgetOverview = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    const [cycles, categories, accounts, incomeSources] = await Promise.all([
      ctx.db
        .query('cycles')
        .withIndex('by_user_and_start', (q) => q.eq('userId', user._id))
        .order('desc')
        .collect(),
      getCategories(ctx, user._id),
      ctx.db
        .query('accounts')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect(),
      ctx.db
        .query('incomeSources')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect(),
    ])
    const nonSpendableAccountIds = new Set<string>(
      accounts
        .filter((account) => !isSpendableAccount(account))
        .map((account) => account._id),
    )
    const oneOffSourceIds = new Set<string>(
      incomeSources
        .filter((source) => !isRecurringIncomeSource(source))
        .map((source) => source._id),
    )

    const cycleViews = await Promise.all(
      cycles.map(async (cycle) => {
        const [budgets, plans, transactions] = await Promise.all([
          ctx.db
            .query('budgets')
            .withIndex('by_user_and_cycle', (q) =>
              q.eq('userId', user._id).eq('cycleId', cycle._id),
            )
            .collect(),
          getCycleIncomePlans(ctx, user._id, cycle._id),
          ctx.db
            .query('transactions')
            .withIndex('by_user_and_cycle', (q) =>
              q.eq('userId', user._id).eq('cycleId', cycle._id),
            )
            .collect(),
        ])

        const plannedByCategory = new Map(
          budgets.map((budget) => [budget.categoryId, budget.plannedAmount]),
        )
        const actualByCategory = spentByCategory(transactions)

        const categoryRows = categories
          .filter((category) => !category.isSystem)
          .map((category) => {
            const plannedAmount = plannedByCategory.get(category.key) ?? 0
            const actualAmount = actualByCategory.get(category.key) ?? 0
            return {
              categoryId: category.key,
              categoryName: category.name,
              budgetGroup: category.budgetGroup,
              plannedAmount,
              actualAmount,
              variance: plannedAmount - actualAmount,
              archived: category.archivedAt !== undefined,
            }
          })

        const incomePlanRows = plans.map((plan) => {
          const landedAmount = landedAmountForSource(
            transactions,
            plan.sourceId,
          )
          const actualAmount = arrivedAmountForPlan(transactions, plan)
          return {
            sourceId: plan.sourceId,
            sourceName: plan.sourceName,
            oneOff: oneOffSourceIds.has(plan.sourceId),
            expectedDayStart: plan.expectedDayStart,
            expectedDayEnd: plan.expectedDayEnd,
            expectedAmount: plan.expectedAmount,
            expectedAmountMax: plan.expectedAmountMax,
            savingsRate: plan.savingsRate,
            isAnchor: plan.isAnchor,
            actualAmount,
            landedAmount,
            markedArrived: plan.markedArrivedAt !== undefined,
            variance: actualAmount - plan.expectedAmount,
          }
        })

        const totalPlanned = categoryRows.reduce(
          (sum, row) => sum + row.plannedAmount,
          0,
        )
        const income = summarizeCycleIncome({
          transactions,
          plans,
          nonSpendableAccountIds,
        })
        const actualSpending = totalBudgetSpending(transactions)
        const actualSavings = transactions.reduce((sum, transaction) => {
          if (transaction.type !== 'allocation') return sum
          if (transaction.direction === 'toSavings') {
            return sum + transaction.amount
          }
          if (transaction.direction === 'toSpending') {
            return sum - transaction.amount
          }
          return sum
        }, 0)
        const {
          target: savingsTarget,
          defaultTarget: defaultSavingsTarget,
          isCustom: hasCustomSavingsTarget,
        } = resolveSavingsTarget({
          customSavingsTarget: cycle.savingsTarget,
          incomePlans: incomePlanRows,
        })

        return {
          cycle,
          spendingLimit: cycle.spendingLimit,
          totalPlanned,
          allocatedAmount: totalPlanned,
          unallocatedAmount: cycle.spendingLimit - totalPlanned,
          plannedIncome: income.plannedIncome,
          expectedIncome: income.expectedIncome,
          actualIncome: income.actualIncome,
          unassignedIncome: income.unassignedIncome,
          investmentIncome: income.investmentIncome,
          actualSpending,
          actualSavings,
          savingsTarget,
          defaultSavingsTarget,
          customSavingsTarget: cycle.savingsTarget,
          hasCustomSavingsTarget,
          savingsVariance: actualSavings - savingsTarget,
          spendingVariance: cycle.spendingLimit - actualSpending,
          remainingAmount: cycle.spendingLimit - actualSpending,
          cashSurplusOrDeficit:
            income.actualIncome - actualSpending - actualSavings,
          categoryRows,
          incomePlans: incomePlanRows,
        }
      }),
    )

    return {
      cycles: cycleViews.map((view, index) => {
        const previous = cycleViews.at(index + 1)
        const previousByCategory = new Map(
          (previous?.categoryRows ?? [])
            .filter((row) => !row.archived)
            .map((row) => [row.categoryId, row.actualAmount]),
        )
        return {
          ...view,
          previousActualSpending: previous
            ? previous.categoryRows
                .filter((row) => !row.archived)
                .reduce((sum, row) => sum + row.actualAmount, 0)
            : undefined,
          categoryRows: view.categoryRows.map((row) => ({
            ...row,
            previousActualAmount: previous
              ? (previousByCategory.get(row.categoryId) ?? 0)
              : undefined,
          })),
        }
      }),
    }
  },
})

/** The spending counted toward one category's budget in a cycle, newest first. */
export const categoryTransactions = query({
  args: { cycleId: v.id('cycles'), categoryId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const transactions = await ctx.db
      .query('transactions')
      .withIndex('by_user_and_cycle', (q) =>
        q.eq('userId', user._id).eq('cycleId', args.cycleId),
      )
      .collect()
    return transactions
      .filter(
        (transaction) =>
          isBudgetExpense(transaction) &&
          transaction.categoryId === args.categoryId,
      )
      .sort((a, b) => b.occurredAt - a.occurredAt)
  },
})

/** A cycle's budget spending by time, for its trends chart. */
export const cycleSpending = query({
  args: { cycleId: v.id('cycles') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const cycle = await requireOwnedCycle(ctx, user._id, args.cycleId)
    const transactions = await ctx.db
      .query('transactions')
      .withIndex('by_user_and_cycle', (q) =>
        q.eq('userId', user._id).eq('cycleId', cycle._id),
      )
      .collect()
    return {
      startsAt: cycle.startsAt,
      endsAt: cycle.endsAt,
      expenses: transactions
        .filter(isBudgetExpense)
        .map(({ amount, occurredAt }) => ({ amount, occurredAt })),
    }
  },
})

export const addTransaction = mutation({
  args: {
    /** Identifies one intended entry. Replaying it returns the first save. */
    requestId: v.optional(v.string()),
    type: userTransactionType,
    suggestedCategoryId: v.optional(v.string()),
    amount: v.number(),
    payee: v.string(),
    categoryId: v.optional(v.string()),
    accountId: v.optional(v.id('accounts')),
    toAccountId: v.optional(v.id('accounts')),
    debtId: v.optional(v.id('debts')),
    newDebtName: v.optional(v.string()),
    restoreArchivedDebt: v.optional(v.boolean()),
    claimAction: v.optional(claimActionValidator),
    adjustPolarity: v.optional(adjustPolarityValidator),
    items: v.optional(v.string()),
    note: v.optional(v.string()),
    sourceId: v.optional(v.id('incomeSources')),
    occurredAt: v.optional(v.number()),
    excludeFromBudget: v.optional(v.boolean()),
    fromSavings: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    if (args.requestId !== undefined) {
      const posted = await findPostedTransaction(
        ctx,
        user._id,
        args.requestId,
        args,
      )
      if (posted) return posted
    }
    const occurredAt = args.occurredAt ?? Date.now()
    const envelope = resolveEnvelopeFields(
      args.type,
      args.fromSavings,
      args.excludeFromBudget,
      args.claimAction,
      Boolean(args.accountId),
    )
    const draft = {
      ...args,
      excludeFromBudget: envelope.excludeFromBudget,
    }
    await validateTransactionInput(ctx, user._id, draft)
    if (args.fromSavings) {
      await assertSavingsHasAmount(ctx, user._id, args.amount)
    }

    let resolvedDebtId = args.debtId
    let resolvedPayee = args.payee
    if (args.type === 'claim') {
      if (args.newDebtName !== undefined) {
        const name = validateDebtName(args.newDebtName)
        const existing = await ctx.db
          .query('debts')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect()
        resolvedDebtId = await ctx.db.insert('debts', {
          userId: user._id,
          name,
          openingBalance: 0,
          sortOrder: existing.length,
        })
        resolvedPayee = name
      } else if (resolvedDebtId) {
        const debt = await requireOwnedDebt(ctx, user._id, resolvedDebtId)
        if (debt.archivedAt !== undefined && args.restoreArchivedDebt) {
          await ctx.db.patch(debt._id, { archivedAt: undefined })
        }
        resolvedPayee = debt.name
      }
    }

    const cycle = await ensureCycleForDate(ctx, user._id, occurredAt)
    const input = await withCapturedFxRate(ctx, user._id, {
      ...draft,
      debtId: resolvedDebtId,
    })

    const transactionId = await insertTransaction(ctx, user._id, {
      userId: user._id,
      cycleId: cycle._id,
      type: args.type,
      amount: args.amount,
      payee: resolvedPayee,
      categoryId: args.categoryId,
      accountId: args.accountId,
      toAccountId: args.toAccountId,
      debtId: resolvedDebtId,
      claimAction: args.claimAction,
      adjustPolarity: args.adjustPolarity,
      walletId: envelope.walletId,
      items: args.items,
      note: args.note,
      sourceId: args.sourceId,
      excludeFromBudget: envelope.excludeFromBudget,
      occurredAt,
      ...(input.fxRate !== undefined ? { fxRate: input.fxRate } : {}),
    })

    await applyTransactionBalanceTransition(ctx, user._id, null, input)
    if (args.requestId !== undefined) {
      await recordPostedRequest(
        ctx,
        user._id,
        args.requestId,
        args,
        transactionId,
      )
    }
    if (args.suggestedCategoryId)
      await recordExpenseCorrection(
        ctx,
        user._id,
        args,
        args.suggestedCategoryId,
      )

    return transactionId
  },
})

export const updateTransaction = mutation({
  args: {
    transactionId: v.id('transactions'),
    type: transactionType,
    amount: v.number(),
    payee: v.string(),
    categoryId: v.optional(v.string()),
    accountId: v.optional(v.id('accounts')),
    toAccountId: v.optional(v.id('accounts')),
    debtId: v.optional(v.id('debts')),
    claimAction: v.optional(claimActionValidator),
    adjustPolarity: v.optional(adjustPolarityValidator),
    items: v.optional(v.string()),
    note: v.optional(v.string()),
    sourceId: v.optional(v.id('incomeSources')),
    occurredAt: v.number(),
    excludeFromBudget: v.optional(v.boolean()),
    fromSavings: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const transaction = await requireOwnedTransaction(
      ctx,
      user._id,
      args.transactionId,
    )

    if (transaction.autoSave) {
      return await updateAutoSaveTransaction(ctx, user._id, transaction, args)
    }

    await assertMutableUserTransaction(ctx, transaction, 'edited')
    await assertHandledIncomeEdit(ctx, transaction, args)

    if (args.type === 'allocation') {
      throw new Error('Transactions cannot be converted into envelope moves')
    }
    if (transaction.type === 'claim' && args.type !== 'claim') {
      throw new Error('Claim transactions cannot change type')
    }
    if (transaction.type !== 'claim' && args.type === 'claim') {
      throw new Error('Transactions cannot be converted into claims')
    }

    const type = transaction.type === 'claim' ? 'claim' : args.type
    const debtId =
      transaction.type === 'claim' ? transaction.debtId : args.debtId
    const debt =
      type === 'claim' && debtId
        ? await requireOwnedDebt(ctx, user._id, debtId)
        : null
    const claimAction =
      type === 'claim'
        ? (args.claimAction ??
          (transaction.claimAction
            ? normalizeClaimAction(transaction.claimAction)
            : undefined))
        : args.claimAction
    const adjustPolarity =
      type === 'claim' && claimAction === 'adjust'
        ? (args.adjustPolarity ??
          normalizeAdjustPolarity(transaction.adjustPolarity, debt?.direction))
        : type === 'claim'
          ? undefined
          : args.adjustPolarity
    const accountId =
      type === 'claim' && claimAction === 'adjust' ? undefined : args.accountId

    const envelope = resolveEnvelopeFields(
      type,
      args.fromSavings,
      args.excludeFromBudget,
      claimAction,
      Boolean(accountId),
    )
    const nextInput = await withCapturedFxRate(ctx, user._id, {
      ...args,
      type,
      accountId,
      debtId,
      claimAction,
      adjustPolarity,
      excludeFromBudget: envelope.excludeFromBudget,
      fxRate: transaction.fxRate,
    })
    await validateTransactionInput(ctx, user._id, nextInput, {
      allowArchivedDebt: type === 'claim',
      allowArchivedSourceId: transaction.sourceId,
      allowArchivedAccounts: {
        accountId: transaction.accountId,
        toAccountId: transaction.toAccountId,
      },
    })
    if (args.fromSavings) {
      await assertSavingsHasAmount(ctx, user._id, args.amount, transaction._id)
    }
    const cycle = await ensureCycleForDate(ctx, user._id, args.occurredAt)
    await applyTransactionBalanceTransition(
      ctx,
      user._id,
      transaction,
      nextInput,
    )
    const payee =
      type === 'claim' ? (debt?.name ?? transaction.payee) : args.payee
    await patchTransaction(ctx, user._id, transaction, {
      type,
      amount: args.amount,
      payee,
      categoryId: args.categoryId,
      accountId,
      toAccountId: args.toAccountId,
      debtId,
      claimAction,
      adjustPolarity,
      walletId: envelope.walletId,
      items: args.items,
      note: args.note,
      sourceId: args.sourceId,
      excludeFromBudget: envelope.excludeFromBudget,
      cycleId: cycle._id,
      occurredAt: args.occurredAt,
      ...(nextInput.fxRate !== undefined ? { fxRate: nextInput.fxRate } : {}),
    })

    return transaction._id
  },
})

export const deleteTransaction = mutation({
  args: {
    transactionId: v.id('transactions'),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const transaction = await requireOwnedTransaction(
      ctx,
      user._id,
      args.transactionId,
    )

    if (transaction.type === 'allocation') {
      await assertSavingsNonNegativeAfterChange(ctx, user._id, transaction._id)
      if (transaction.autoSave) {
        const autoSaveEvent = await ctx.db
          .query('autoSaveEvents')
          .withIndex('by_allocation', (q) =>
            q.eq('allocationTransactionId', transaction._id),
          )
          .first()
        if (autoSaveEvent) {
          await ctx.db.delete(autoSaveEvent._id)
        }
      }
      return await removeTransaction(ctx, user._id, transaction)
    }

    await assertMutableUserTransaction(ctx, transaction, 'deleted')
    await applyTransactionBalanceTransition(ctx, user._id, transaction, null)
    return await removeTransaction(ctx, user._id, transaction)
  },
})

export const listDebts = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireAuthUser(ctx)
    const [debts, checkpoint] = await Promise.all([
      ctx.db
        .query('debts')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .collect(),
      latestCheckpoint(ctx, user._id),
    ])
    return sortDebtsByBalance(
      await Promise.all(
        debts.map((debt) => presentDebt(ctx, user._id, debt, checkpoint)),
      ),
    )
  },
})

export const getDebt = query({
  args: { debtId: v.id('debts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const [debt, checkpoint] = await Promise.all([
      requireOwnedDebt(ctx, user._id, args.debtId),
      latestCheckpoint(ctx, user._id),
    ])
    const presented = await presentDebt(ctx, user._id, debt, checkpoint)
    const rawMovements = await getClaimMovements(ctx, user._id, debt._id)
    const normalized = rawMovements.map((transaction) => {
      const action = transaction.claimAction
        ? normalizeClaimAction(transaction.claimAction)
        : ('give' as const)
      const adjustPolarity =
        action === 'adjust'
          ? normalizeAdjustPolarity(transaction.adjustPolarity, debt.direction)
          : undefined
      return {
        ...transaction,
        claimAction: action,
        adjustPolarity,
        action,
        createdAt: transaction._creationTime,
      }
    })
    const flows = summarizeDebtFlows(normalized)
    const movements = computeRunningHistory(
      presented.openingBalance,
      normalized,
    ).map(({ action: _action, createdAt: _createdAt, ...movement }) => movement)
    return {
      ...presented,
      totalGiven: flows.totalGiven,
      totalReceived: flows.totalReceived,
      movements,
    }
  },
})

export const createDebt = mutation({
  args: {
    name: v.string(),
    openingBalance: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const name = validateDebtName(args.name)
    await assertUniqueDebtName(ctx, user._id, name)
    const openingBalance = roundDebtMoney(args.openingBalance ?? 0)
    assertFiniteAmount(openingBalance, 'Opening balance')
    const existing = await ctx.db
      .query('debts')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect()
    return await ctx.db.insert('debts', {
      userId: user._id,
      name,
      openingBalance,
      sortOrder: existing.length,
    })
  },
})

export const updateDebt = mutation({
  args: {
    debtId: v.id('debts'),
    name: v.optional(v.string()),
    openingBalance: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const debt = await requireOwnedDebt(ctx, user._id, args.debtId)
    if (args.openingBalance !== undefined) {
      assertDebtOpeningBalanceMutable(debt.archivedAt)
    }
    const patch: {
      name?: string
      openingBalance?: number
      direction?: undefined
    } = {}
    if (args.name !== undefined) {
      const name = validateDebtName(args.name)
      await assertUniqueDebtName(ctx, user._id, name, debt._id)
      patch.name = name
    }
    if (args.openingBalance !== undefined) {
      const openingBalance = roundDebtMoney(args.openingBalance)
      assertFiniteAmount(openingBalance, 'Opening balance')
      if (debt.direction !== undefined) {
        await normalizeLegacyDebtMovements(ctx, user._id, debt)
        patch.direction = undefined
      }
      patch.openingBalance = openingBalance
      await invalidateAllCheckpoints(ctx, user._id)
    }
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(debt._id, patch)
    }
    if (patch.name !== undefined && patch.name !== debt.name) {
      // Claims carry their debt's name as payee, so keep the feed in step.
      for (const claim of await getClaimMovements(ctx, user._id, debt._id)) {
        await ctx.db.patch(claim._id, { payee: patch.name })
      }
    }
    return debt._id
  },
})

export const archiveDebt = mutation({
  args: { debtId: v.id('debts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const debt = await requireOwnedDebt(ctx, user._id, args.debtId)
    if (debt.archivedAt !== undefined) return debt._id
    const balance = await computeDebtBalanceFromDb(ctx, user._id, debt)
    if (balance !== 0) {
      throw new ConvexError(
        'Settle or adjust the balance to zero before archiving',
      )
    }
    await ctx.db.patch(debt._id, { archivedAt: Date.now() })
    return debt._id
  },
})

export const restoreDebt = mutation({
  args: { debtId: v.id('debts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const debt = await requireOwnedDebt(ctx, user._id, args.debtId)
    if (debt.archivedAt === undefined) return debt._id
    const name = validateDebtName(debt.name)
    await assertUniqueDebtName(ctx, user._id, name, debt._id)
    await ctx.db.patch(debt._id, { archivedAt: undefined })
    return debt._id
  },
})

export const mergeDebt = mutation({
  args: { sourceId: v.id('debts'), targetId: v.id('debts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    if (args.sourceId === args.targetId) {
      throw new ConvexError('Pick a different debt to merge into')
    }
    const [source, target] = await Promise.all([
      requireOwnedDebt(ctx, user._id, args.sourceId),
      requireOwnedDebt(ctx, user._id, args.targetId),
    ])
    if (source.archivedAt !== undefined || target.archivedAt !== undefined) {
      throw new ConvexError('Restore archived debts before merging')
    }
    if (target.direction !== undefined) {
      await normalizeLegacyDebtMovements(ctx, user._id, target)
    }
    await mergeDebtClaims(ctx, user._id, source, target)
    const combinedOpening = roundDebtMoney(
      normalizeDebtOpeningBalance(target.openingBalance, target.direction) +
        normalizeDebtOpeningBalance(source.openingBalance, source.direction),
    )
    await ctx.db.patch(target._id, {
      openingBalance: combinedOpening,
      direction: undefined,
    })
    await ctx.db.delete(source._id)
    return target._id
  },
})

async function updateAutoSaveTransaction(
  ctx: MutationCtx,
  userId: string,
  transaction: Doc<'transactions'>,
  args: {
    type: Doc<'transactions'>['type']
    amount: number
    accountId?: Id<'accounts'>
    toAccountId?: Id<'accounts'>
    categoryId?: string
    occurredAt: number
    items?: string
    note?: string
  },
) {
  if (args.type !== 'allocation') {
    throw new Error('Auto-save allocations cannot change type')
  }
  if (args.toAccountId) {
    throw new Error('Auto-save moves to Savings, not another account')
  }
  if (args.categoryId) {
    throw new Error('A category is only valid for expenses')
  }

  assertPositiveAmount(args.amount)
  await assertSavingsNonNegativeAfterChange(ctx, userId, transaction._id, {
    type: 'allocation',
    direction: transaction.direction ?? 'toSavings',
    amount: args.amount,
  })
  const autoSaveEvent = await ctx.db
    .query('autoSaveEvents')
    .withIndex('by_allocation', (q) =>
      q.eq('allocationTransactionId', transaction._id),
    )
    .first()
  if (autoSaveEvent) {
    const linkedIncome = await ctx.db.get(autoSaveEvent.transactionId)
    if (linkedIncome && args.amount > linkedIncome.amount) {
      throw new ConvexError('Auto-save cannot be more than the income amount')
    }
    await ctx.db.patch(autoSaveEvent._id, { amount: args.amount })
  }
  const cycle = await ensureCycleForDate(ctx, userId, args.occurredAt)

  await patchTransaction(ctx, userId, transaction, {
    amount: args.amount,
    items: args.items,
    note: args.note,
    cycleId: cycle._id,
    occurredAt: args.occurredAt,
  })

  return transaction._id
}

export const confirmAutoSave = mutation({
  args: {
    transactionId: v.id('transactions'),
    amount: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    assertPositiveAmount(args.amount)

    const incomeTransaction = await requireOwnedIncomeTransaction(
      ctx,
      user._id,
      args.transactionId,
    )
    const cycle = await ensureCurrentCycle(ctx, user._id)

    if (incomeTransaction.cycleId !== cycle._id) {
      throw new ConvexError(
        'This income is from an earlier cycle, so its auto-save can no longer change',
      )
    }

    if (args.amount > incomeTransaction.amount) {
      throw new ConvexError('Auto-save cannot be more than the income amount')
    }

    await assertNoAutoSaveEvent(ctx, args.transactionId)
    const settings = await requireSettings(ctx, user._id)
    const [source, cyclePlans] = await Promise.all([
      incomeTransaction.sourceId
        ? ctx.db.get(incomeTransaction.sourceId)
        : Promise.resolve(null),
      getCycleIncomePlans(ctx, user._id, incomeTransaction.cycleId),
    ])
    const cyclePlan = incomeTransaction.sourceId
      ? cyclePlans.find((plan) => plan.sourceId === incomeTransaction.sourceId)
      : undefined
    const savingsRate =
      cyclePlan?.savingsRate ??
      source?.savingsRate ??
      settings.defaultSavingsRate

    const transactionId = await insertTransaction(ctx, user._id, {
      userId: user._id,
      cycleId: incomeTransaction.cycleId,
      type: 'allocation',
      direction: 'toSavings',
      amount: args.amount,
      payee: `Auto-save — ${Math.round(savingsRate * 100)}% of income`,
      walletId: 'savings',
      autoSave: true,
      excludeFromBudget: true,
      occurredAt: Date.now(),
    })
    await ctx.db.insert('autoSaveEvents', {
      userId: user._id,
      transactionId: args.transactionId,
      allocationTransactionId: transactionId,
      status: 'confirmed',
      amount: args.amount,
    })

    return transactionId
  },
})

export const dismissAutoSave = mutation({
  args: {
    transactionId: v.id('transactions'),
    amount: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    assertPositiveAmount(args.amount)

    const incomeTransaction = await requireOwnedIncomeTransaction(
      ctx,
      user._id,
      args.transactionId,
    )
    const cycle = await ensureCurrentCycle(ctx, user._id)

    if (incomeTransaction.cycleId !== cycle._id) {
      throw new ConvexError(
        'This income is from an earlier cycle, so its auto-save can no longer change',
      )
    }

    await assertNoAutoSaveEvent(ctx, args.transactionId)

    return await ctx.db.insert('autoSaveEvents', {
      userId: user._id,
      transactionId: args.transactionId,
      status: 'dismissed',
      amount: args.amount,
    })
  },
})

export const moveSavings = mutation({
  args: {
    amount: v.number(),
    direction: allocationDirection,
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    assertPositiveAmount(args.amount)

    const settings = await requireSettings(ctx, user._id)
    const savingsBalance = await computeSavingsBalance(ctx, user._id, settings)

    // Spending may go negative when moving to savings. That means the savings
    // earmark is larger than spendable cash — cutting into tangible savings.
    if (args.direction === 'toSpending' && args.amount > savingsBalance) {
      throw new ConvexError('Not enough in savings')
    }

    const cycle = await ensureCurrentCycle(ctx, user._id)
    return await insertTransaction(ctx, user._id, {
      userId: user._id,
      cycleId: cycle._id,
      type: 'allocation',
      direction: args.direction,
      amount: args.amount,
      payee:
        args.direction === 'toSavings'
          ? 'Moved to savings'
          : 'Moved to spending',
      walletId: 'savings',
      excludeFromBudget: true,
      occurredAt: Date.now(),
    })
  },
})

export const createAccount = mutation({
  args: onboardingAccount,
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await createAccountForUser(ctx, user._id, args)
  },
})

export const updateAccount = mutation({
  args: {
    accountId: v.id('accounts'),
    name: v.string(),
    kind: accountKind,
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await updateAccountForUser(ctx, user._id, args.accountId, {
      name: args.name,
      kind: args.kind,
    })
  },
})

/** Deletes an unused empty account, or archives it if history references it. */
export const removeAccount = mutation({
  args: { accountId: v.id('accounts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await removeAccountForUser(ctx, user._id, args.accountId)
  },
})

export const restoreAccount = mutation({
  args: { accountId: v.id('accounts') },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await restoreAccountForUser(ctx, user._id, args.accountId)
  },
})

export const updateSettings = mutation({
  args: {
    usdRate: v.optional(v.number()),
    defaultSavingsRate: v.optional(v.number()),
    paydayDay: v.optional(v.number()),
    defaultExpenseAccountId: v.optional(v.id('accounts')),
    defaultTransferFromAccountId: v.optional(v.id('accounts')),
    defaultTransferToAccountId: v.optional(v.id('accounts')),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    await updateSettingsForUser(ctx, user._id, args)
    return null
  },
})

export const setAccountSpendable = mutation({
  args: {
    accountId: v.id('accounts'),
    includeInSpendable: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const account = await requireOwnedAccount(ctx, user._id, args.accountId)
    await ctx.db.patch(account._id, {
      includeInSpendable: args.includeInSpendable,
    })
    return account._id
  },
})

export const logInvestmentReturn = mutation({
  args: {
    accountId: v.id('accounts'),
    actual: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    return await logInvestmentReturnForUser(ctx, user._id, args)
  },
})

export const absorbAdjustment = mutation({
  args: {
    accountId: v.id('accounts'),
    actual: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireAuthUser(ctx)
    const account = await requireActiveAccount(ctx, user._id, args.accountId)
    const delta = args.actual - account.balance

    if (delta === 0) {
      return null
    }

    let fxRate: number | undefined
    let canonicalAmount = roundMoney(Math.abs(delta))
    if (account.currency === 'USD') {
      fxRate = (await requireSettings(ctx, user._id)).usdRate
      canonicalAmount = currencyToMwk(Math.abs(delta), 'USD', fxRate)
    }
    const cycle = await ensureCurrentCycle(ctx, user._id)
    const type = delta < 0 ? 'expense' : 'income'
    const transactionId = await insertTransaction(ctx, user._id, {
      userId: user._id,
      cycleId: cycle._id,
      type,
      amount: canonicalAmount,
      payee: 'Balance adjustment',
      categoryId: type === 'expense' ? 'adjustment' : undefined,
      accountId: account._id,
      walletId: 'spending',
      note: args.note,
      adjustment: true,
      excludeFromBudget: true,
      occurredAt: Date.now(),
      ...(fxRate !== undefined ? { fxRate } : {}),
    })

    await ctx.db.patch(account._id, { balance: args.actual })

    return transactionId
  },
})

async function requireExpenseAlias(
  ctx: ReadCtx,
  userId: string,
  id: Id<'expenseAliases'>,
) {
  const existing = await ctx.db.get(id)
  if (!existing || existing.userId !== userId)
    throw new ConvexError('Shortcut not found')
}

export const saveExpenseAlias = mutation({
  args: {
    id: v.optional(v.id('expenseAliases')),
    alias: v.string(),
    accountId: v.id('accounts'),
    categoryId: v.string(),
    payee: v.string(),
  },
  handler: async (ctx, args) => {
    const { _id: userId } = await requireAuthUser(ctx)
    if (args.id) await requireExpenseAlias(ctx, userId, args.id)
    const alias = normalizeAlias(args.alias)
    const payee = args.payee.trim().replace(/\s+/g, ' ')
    if (
      !alias ||
      alias.length > MAX_ALIAS_LENGTH ||
      !payee ||
      payee.length > 256
    ) {
      throw new ConvexError('Enter a valid shortcut and payee')
    }
    const [account, categories, matches] = await Promise.all([
      requireOwnedAccount(ctx, userId, args.accountId),
      getCategories(ctx, userId),
      ctx.db
        .query('expenseAliases')
        .withIndex('by_user_and_alias', (q) =>
          q.eq('userId', userId).eq('alias', alias),
        )
        .collect(),
    ])
    const category = categories.find((c) => c.key === args.categoryId)
    if (
      account.archivedAt !== undefined ||
      !category ||
      category.archivedAt !== undefined ||
      category.isSystem
    ) {
      throw new ConvexError('Choose an active expense template')
    }
    const target = {
      userId,
      alias,
      payee,
      categoryId: args.categoryId,
      accountId: args.accountId,
    }
    if (
      matches.some(
        (row) =>
          row._id !== args.id &&
          expenseTargetKey(row) === expenseTargetKey(target),
      )
    ) {
      throw new ConvexError('This shortcut already links to that expense')
    }
    if (args.id) {
      await ctx.db.patch(args.id, target)
      return args.id
    }
    return await ctx.db.insert('expenseAliases', target)
  },
})

export const deleteExpenseAlias = mutation({
  args: { id: v.id('expenseAliases') },
  handler: async (ctx, { id }) => {
    const user = await requireAuthUser(ctx)
    await requireExpenseAlias(ctx, user._id, id)
    await ctx.db.delete(id)
  },
})

export const decideExpenseRule = mutation({
  args: {
    id: v.id('expenseRules'),
    action: v.union(
      v.literal('accept'),
      v.literal('decline'),
      v.literal('undo'),
    ),
  },
  handler: async (ctx, { id, action }) => {
    const user = await requireAuthUser(ctx)
    const rule = await ctx.db.get(id)
    if (
      !rule ||
      rule.userId !== user._id ||
      rule.count !== CORRECTIONS_REQUIRED ||
      rule.active !== (action === 'undo')
    )
      throw new ConvexError('This preference is no longer available')
    if (action === 'accept') {
      const account = await requireOwnedAccount(ctx, user._id, rule.accountId)
      const categories = await getCategories(ctx, user._id)
      if (
        account.archivedAt !== undefined ||
        ![rule.categoryId, rule.suggestedCategoryId].every((key) =>
          categories.some(
            (c) => c.key === key && !c.isSystem && c.archivedAt === undefined,
          ),
        )
      )
        throw new ConvexError('This expense template is no longer available')
      await ctx.db.patch(id, { active: true })
    } else {
      await ctx.db.delete(id)
    }
  },
})
