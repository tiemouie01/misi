import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  categories: defineTable({
    userId: v.string(),
    key: v.string(),
    name: v.string(),
    icon: v.string(),
    color: v.string(),
    budgetGroup: v.union(v.literal('needs'), v.literal('wants')),
    sortOrder: v.number(),
    isSystem: v.boolean(),
    archivedAt: v.optional(v.number()),
  }).index('by_user', ['userId']),
  expenseRules: defineTable({
    userId: v.string(),
    payeeKey: v.string(),
    payee: v.string(),
    accountId: v.id('accounts'),
    suggestedCategoryId: v.string(),
    categoryId: v.string(),
    count: v.number(),
    active: v.boolean(),
  }).index('by_user_and_target', ['userId', 'accountId', 'payeeKey']),
  expenseAliases: defineTable({
    userId: v.string(),
    alias: v.string(),
    payee: v.string(),
    categoryId: v.string(),
    accountId: v.id('accounts'),
  }).index('by_user_and_alias', ['userId', 'alias']),
  accounts: defineTable({
    userId: v.string(),
    name: v.string(),
    kind: v.union(
      v.literal('bank'),
      v.literal('mobile'),
      v.literal('cash'),
      v.literal('investment'),
    ),
    currency: v.union(v.literal('MWK'), v.literal('USD')),
    balance: v.number(),
    sortOrder: v.number(),
    includeInSpendable: v.optional(v.boolean()),
    archivedAt: v.optional(v.number()),
  }).index('by_user', ['userId']),
  cycles: defineTable({
    userId: v.string(),
    label: v.string(),
    startsAt: v.number(),
    endsAt: v.number(),
    spendingLimit: v.number(),
    /** Optional custom savings target; omitted cycles use income plan rates. */
    savingsTarget: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_user_and_start', ['userId', 'startsAt']),
  transactions: defineTable({
    userId: v.string(),
    cycleId: v.id('cycles'),
    type: v.union(
      v.literal('expense'),
      v.literal('income'),
      v.literal('transfer'),
      v.literal('allocation'),
      v.literal('claim'),
    ),
    amount: v.number(),
    fxRate: v.optional(v.number()),
    payee: v.string(),
    categoryId: v.optional(v.string()),
    accountId: v.optional(v.id('accounts')),
    toAccountId: v.optional(v.id('accounts')),
    debtId: v.optional(v.id('debts')),
    claimAction: v.optional(
      v.union(
        v.literal('give'),
        v.literal('receive'),
        v.literal('adjust'),
        // Legacy actions kept temporarily for safe in-place migration.
        v.literal('borrow'),
        v.literal('lend'),
        v.literal('repay'),
        v.literal('collect'),
      ),
    ),
    adjustPolarity: v.optional(
      v.union(
        v.literal('toward_owed_to_you'),
        v.literal('toward_you_owe'),
        // Legacy polarities kept temporarily for safe in-place migration.
        v.literal('increase'),
        v.literal('decrease'),
      ),
    ),
    direction: v.optional(
      v.union(v.literal('toSavings'), v.literal('toSpending')),
    ),
    walletId: v.string(),
    items: v.optional(v.string()),
    note: v.optional(v.string()),
    adjustment: v.optional(v.boolean()),
    autoSave: v.optional(v.boolean()),
    excludeFromBudget: v.boolean(),
    sourceId: v.optional(v.id('incomeSources')),
    occurredAt: v.number(),
  })
    .index('by_user_and_cycle', ['userId', 'cycleId'])
    .index('by_user', ['userId'])
    .index('by_user_and_time', ['userId', 'occurredAt'])
    .index('by_user_and_type_and_time', ['userId', 'type', 'occurredAt'])
    .index('by_user_and_wallet_and_time', ['userId', 'walletId', 'occurredAt'])
    .index('by_user_and_category', ['userId', 'categoryId'])
    .index('by_user_and_debt_and_time', ['userId', 'debtId', 'occurredAt'])
    .index('by_user_and_account', ['userId', 'accountId'])
    .index('by_user_and_to_account', ['userId', 'toAccountId']),
  /**
   * One row per new entry posted with a request ID, so a replay posts once.
   * Rows outlive a deleted transaction: a late replay must not bring it back.
   */
  postedRequests: defineTable({
    userId: v.string(),
    requestId: v.string(),
    /** SHA-256 of the request, so its payee and note are not stored twice. */
    contentHash: v.string(),
    transactionId: v.id('transactions'),
  }).index('by_user_and_request', ['userId', 'requestId']),
  budgets: defineTable({
    userId: v.string(),
    cycleId: v.id('cycles'),
    categoryId: v.string(),
    plannedAmount: v.number(),
  })
    .index('by_user_and_cycle', ['userId', 'cycleId'])
    .index('by_user_and_category', ['userId', 'categoryId']),
  incomeSources: defineTable({
    userId: v.string(),
    name: v.string(),
    expectedDayStart: v.number(),
    expectedDayEnd: v.number(),
    expectedAmount: v.number(),
    expectedAmountMax: v.optional(v.number()),
    savingsRate: v.number(),
    isAnchor: v.boolean(),
    sortOrder: v.number(),
    archivedAt: v.optional(v.number()),
    /** Set on one-off income: it belongs to this cycle only and never rolls over. */
    oneOffCycleId: v.optional(v.id('cycles')),
  }).index('by_user', ['userId']),
  cycleIncomePlans: defineTable({
    userId: v.string(),
    cycleId: v.id('cycles'),
    sourceId: v.id('incomeSources'),
    sourceName: v.string(),
    expectedDayStart: v.number(),
    expectedDayEnd: v.number(),
    expectedAmount: v.number(),
    expectedAmountMax: v.optional(v.number()),
    savingsRate: v.number(),
    isAnchor: v.boolean(),
    /**
     * Ticked off as arrived by hand, with no income linked. A confirmation
     * only: it creates no transaction and leaves balances alone.
     */
    markedArrivedAt: v.optional(v.number()),
  })
    .index('by_user_and_cycle', ['userId', 'cycleId'])
    .index('by_user_and_cycle_and_source', ['userId', 'cycleId', 'sourceId'])
    .index('by_user_and_source', ['userId', 'sourceId']),
  debts: defineTable({
    userId: v.string(),
    name: v.string(),
    // Optional legacy field kept temporarily for safe in-place migration.
    direction: v.optional(
      v.union(v.literal('you_owe'), v.literal('owed_to_you')),
    ),
    // Signed opening balance in MWK: > 0 owed to you, < 0 you owe, 0 settled.
    openingBalance: v.number(),
    sortOrder: v.number(),
    archivedAt: v.optional(v.number()),
  }).index('by_user', ['userId']),
  settings: defineTable({
    userId: v.string(),
    usdRate: v.number(),
    defaultSavingsRate: v.number(),
    autoSaveSourceAccountId: v.optional(v.id('accounts')),
    defaultExpenseAccountId: v.optional(v.id('accounts')),
    defaultTransferFromAccountId: v.optional(v.id('accounts')),
    defaultTransferToAccountId: v.optional(v.id('accounts')),
    savingsOpeningBalance: v.number(),
    paydayDay: v.optional(v.number()),
    onboardedAt: v.optional(v.number()),
  }).index('by_user', ['userId']),
  cycleCheckpoints: defineTable({
    userId: v.string(),
    cycleId: v.id('cycles'),
    asOf: v.number(),
    savingsBalance: v.number(),
    debtRemaining: v.array(
      v.object({
        debtId: v.id('debts'),
        remaining: v.number(),
      }),
    ),
  })
    .index('by_user_and_as_of', ['userId', 'asOf'])
    .index('by_user_and_cycle', ['userId', 'cycleId']),
  autoSaveEvents: defineTable({
    userId: v.string(),
    transactionId: v.id('transactions'),
    allocationTransactionId: v.optional(v.id('transactions')),
    status: v.union(v.literal('confirmed'), v.literal('dismissed')),
    amount: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_transaction', ['transactionId'])
    .index('by_allocation', ['allocationTransactionId']),
})
