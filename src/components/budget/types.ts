import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type BudgetGroup = 'needs' | 'wants'

export type BudgetTab = 'current' | 'trends' | 'history'

export type BudgetCategoryStatus =
  'on-track' | 'watch' | 'over-budget' | 'not-started'

export interface BudgetCategoryPlan {
  id: string
  name: string
  group: BudgetGroup
  planned: number
  spent: number
  previousSpent?: number
  archived?: boolean
  icon?: LucideIcon
  color?: string
}

export interface BudgetIncomeSourcePlan {
  id: string
  name: string
  expectedAmount: number
  expectedAmountMax?: number
  actualAmount: number
  /** Income linked to the line; actualAmount also counts a hand tick. */
  landedAmount?: number
  /** Ticked off as arrived by hand, with no income linked. */
  markedArrived?: boolean
  savingsRate: number
  status?: 'landed' | 'pending' | 'partial'
  note?: string
  icon?: LucideIcon
  /** Applies to this cycle only; edited on the Budget page, not with sources. */
  oneOff?: boolean
  expectedDay?: number
}

export interface BudgetCycle {
  id: string
  label: string
  rangeLabel?: string
  expectedIncome: number
  actualIncome?: number
  unassignedIncome?: number
  /** Investment returns logged on non-spendable accounts this cycle, tracked separately from income. */
  investmentIncome?: number
  actualSavings?: number
  actualSpending?: number
  /** Custom savings target override for this cycle; omitted uses income source rates. */
  customSavingsTarget?: number
  isClosed?: boolean
  spendingLimit: number
  categories: readonly BudgetCategoryPlan[]
  incomeSources?: readonly BudgetIncomeSourcePlan[]
  daysElapsed?: number
  totalDays?: number
  previousActualSpending?: number
}

export interface BudgetHistoryRow {
  id: string
  label: string
  rangeLabel?: string
  income: number
  needs: number
  wants: number
  savings: number
  spent: number
  surplus: number
}

export interface BudgetPlanUpdate {
  cycleId: string
  spendingLimit: number
  /** Custom savings target in kwacha, or null to use income source percentages. */
  savingsTarget?: number | null
  categoryPlans: readonly BudgetCategoryPlanUpdate[]
  incomePlans?: readonly BudgetIncomePlanUpdate[]
}

export interface BudgetCategoryPlanUpdate {
  categoryId: string
  plannedAmount: number
}

export interface BudgetIncomePlanUpdate {
  sourceId: string
  expectedAmount: number
  expectedAmountMax?: number
  savingsRate: number
}

export interface BudgetOneOffIncomeUpdate {
  cycleId: string
  /** Set when editing an existing one-off line. */
  id?: string
  name: string
  expectedAmount: number
  expectedDay?: number
}

/** What the category sheet hands the transaction list it shows. */
export interface BudgetCategoryTransactionsSlot {
  cycleId: string
  categoryId: string
  /** Closes the sheet, e.g. before opening an edit flow over it. */
  close: () => void
}

export interface BudgetPageProps {
  cycles: readonly BudgetCycle[]
  history?: readonly BudgetHistoryRow[]
  currentCycleId?: string
  /** Symbol for the plan editor's kwacha inputs. */
  currency?: string
  /** Formats kwacha figures everywhere outside the plan editor, e.g. in
   * dollars. Defaults to whole kwacha. */
  formatMoney?: (kwacha: number) => string
  defaultTab?: BudgetTab
  className?: string
  onCycleChange?: (cycleId: string) => void
  onTabChange?: (tab: BudgetTab) => void
  onManageIncomeSources?: () => void
  onSavePlan?: (update: BudgetPlanUpdate) => void | Promise<void>
  onSaveOneOffIncome?: (update: BudgetOneOffIncomeUpdate) => Promise<void>
  onRemoveOneOffIncome?: (id: string) => Promise<void>
  /** Ticks a line off as arrived without logging income, or undoes it. */
  onSetIncomeArrived?: (
    cycleId: string,
    sourceId: string,
    arrived: boolean,
  ) => void
  /** Renders a cycle's spending chart for the Trends tab. */
  renderSpendChart?: (cycle: BudgetCycle) => ReactNode
  /** Renders a category's transactions; when set, category rows open a sheet. */
  renderCategoryTransactions?: (
    slot: BudgetCategoryTransactionsSlot,
  ) => ReactNode
}
