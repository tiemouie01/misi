import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
import { Bead } from '#/components/debts/glass-list'
import { useMoneyFormat } from '#/lib/use-transaction-currency'

import type { Debt } from '#/lib/app-data'

export function DebtsSummary({ debts }: { debts: Debt[] }) {
  const money = useMoneyFormat()

  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
      {(['you_owe', 'owed_to_you'] as const).map((direction) => {
        const open = debts.filter(
          (debt) => !debt.archived && debt.direction === direction,
        )
        const total = open.reduce((sum, debt) => sum + debt.remaining, 0)
        const youOwe = direction === 'you_owe'
        const Icon = youOwe ? ArrowUpRight : ArrowDownLeft
        return (
          <GlassTile
            key={direction}
            className="min-w-0 gap-2 p-4 sm:gap-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Bead
                className="size-8"
                color={youOwe ? 'var(--coral)' : 'var(--palm)'}
              >
                <Icon className="size-4" />
              </Bead>
              <h2 className="font-semibold">
                {youOwe ? 'You owe' : 'Owed to you'}
              </h2>
              <span className="ml-auto text-sm text-sea-ink-soft">
                {open.length} {open.length === 1 ? 'debt' : 'debts'}
              </span>
            </div>
            <p className="text-3xl font-extrabold tracking-tight tabular-nums [overflow-wrap:anywhere] lg:text-4xl xl:text-5xl">
              {money(total)}
            </p>
          </GlassTile>
        )
      })}
    </div>
  )
}
