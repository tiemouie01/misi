import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
import { Bead } from '#/components/debts/glass-list'
import { useMoneyFormat } from '#/lib/use-transaction-currency'

import type { Debt } from '#/lib/app-data'

export function DebtsSummary({ debts }: { debts: Debt[] }) {
  const money = useMoneyFormat()

  const active = debts.filter((debt) => !debt.archived)
  const cards = [
    {
      key: 'you_owe',
      label: 'You owe',
      color: 'var(--coral)',
      Icon: ArrowUpRight,
      items: active.filter((debt) => debt.balance < 0),
    },
    {
      key: 'owed_to_you',
      label: 'Owed to you',
      color: 'var(--palm)',
      Icon: ArrowDownLeft,
      items: active.filter((debt) => debt.balance > 0),
    },
  ] as const

  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
      {cards.map(({ key, label, color, Icon, items }) => {
        const total = items.reduce(
          (sum, debt) => sum + Math.abs(debt.balance),
          0,
        )
        return (
          <GlassTile key={key} className="min-w-0 gap-2 p-4 sm:gap-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Bead className="size-8" color={color}>
                <Icon className="size-4" />
              </Bead>
              <h2 className="font-semibold">{label}</h2>
              <span className="ml-auto text-sm text-sea-ink-soft">
                {items.length} {items.length === 1 ? 'debt' : 'debts'}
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
