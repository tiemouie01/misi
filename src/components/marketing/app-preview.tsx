import { Bus, ShoppingBasket, Smartphone, Wallet } from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
import { Card } from '#/components/ui/card'
import { Progress } from '#/components/ui/progress'
import { CYCLE, accountMwkValue, formatK, seedAccounts } from '#/lib/app-data'

const TOTAL_SPENT = 214_500
const spendingLeft = CYCLE.spendingLimit - TOTAL_SPENT
const totalInAccounts = seedAccounts.reduce(
  (sum, account) => sum + accountMwkValue(account),
  0,
)

const recentSpending = [
  { icon: Bus, label: 'Bus fare', amount: 3_500 },
  { icon: ShoppingBasket, label: 'Market', amount: 12_000 },
  { icon: Smartphone, label: 'Airtime', amount: 2_000 },
]

export function AppPreview() {
  return (
    <figure className="mx-auto w-full max-w-md lg:mr-0">
      <figcaption className="sr-only">
        Example budget and spending in Misi
      </figcaption>
      <GlassTile className="gap-4 rounded-[2.25rem] p-3 sm:p-4">
        <div className="px-3 pt-3 sm:px-4 sm:pt-4">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold text-sea-ink-soft">
            <p>Left to spend</p>
            <span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-3 py-1 text-xs">
              {CYCLE.daysRemaining} days left
            </span>
          </div>
          <p className="mt-2 text-[clamp(2rem,9vw,3.25rem)] leading-tight font-bold tracking-[-0.05em] tabular-nums">
            {formatK(spendingLeft)}
          </p>
          <Progress
            variant="water"
            className="mt-4"
            aria-label="Remaining spending budget"
            value={spendingLeft}
            max={CYCLE.spendingLimit}
          />
          <div className="mt-3 flex flex-wrap justify-between gap-1 text-sm text-sea-ink-soft">
            <p>
              <strong className="text-sea-ink">
                {formatK(Math.floor(spendingLeft / CYCLE.daysRemaining))}
              </strong>{' '}
              per day
            </p>
            <p>Payday {CYCLE.endsOn}</p>
          </div>
        </div>
        <Card
          variant="panel"
          glass
          className="gap-0 rounded-[1.6rem] p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">Latest spending</p>
            <p className="text-xs text-sea-ink-soft">Today</p>
          </div>
          <ul className="mt-2 divide-y divide-(--line)">
            {recentSpending.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-3 py-2.5 text-sm font-semibold"
              >
                <span className="grid size-9 place-items-center rounded-full bg-lagoon-deep/10 text-lagoon-deep">
                  <item.icon className="size-4.5" />
                </span>
                {item.label}
                <span className="ml-auto tabular-nums">
                  −{formatK(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2 text-sm sm:px-4">
          <Wallet className="size-4 text-lagoon-deep" />
          <span className="text-sea-ink-soft">All accounts</span>
          <strong className="ml-auto tabular-nums">
            {formatK(totalInAccounts)}
          </strong>
        </div>
      </GlassTile>
    </figure>
  )
}
