import {
  Bus,
  CalendarDays,
  ShoppingBasket,
  Smartphone,
  Wallet,
} from 'lucide-react'

import { MisiWaveLive } from '#/components/mascot/misi-wave-live'
import { GlassTile } from '#/components/app/home-glass'
import { Badge } from '#/components/ui/badge'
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
  {
    icon: Bus,
    tone: 'bg-lagoon/15 text-lagoon-deep',
    label: 'Bus fare',
    amount: 3_500,
  },
  {
    icon: ShoppingBasket,
    tone: 'bg-palm/15 text-palm',
    label: 'Market',
    amount: 12_000,
  },
  {
    icon: Smartphone,
    tone: 'bg-coral/15 text-coral-deep',
    label: 'Airtime',
    amount: 2_000,
  },
]

export function AppPreview() {
  return (
    <figure className="mx-auto w-full max-w-[29rem] lg:mr-0">
      <figcaption className="sr-only">
        Example budget and spending in Misi
      </figcaption>
      <GlassTile className="gap-5 rounded-[2.25rem] p-3 sm:p-4">
        <div className="px-3 pt-3 sm:px-4 sm:pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-sea-ink-soft">
            <div className="flex items-center gap-2">
              <MisiWaveLive
                className="lg:[--wave-width:64px]"
                size={52}
                level={spendingLeft / CYCLE.spendingLimit}
              />
              <p className="text-base text-(--water-foam)">Left to spend</p>
            </div>
            <Badge
              variant="secondary"
              className="gap-1.5 py-1.5 text-xs tracking-normal"
            >
              <CalendarDays aria-hidden />
              {CYCLE.daysRemaining} days left
            </Badge>
          </div>
          <p className="mt-2 text-[clamp(2.5rem,12vw,3.5rem)] leading-tight font-bold tracking-[-0.05em] tabular-nums">
            {formatK(spendingLeft)}
          </p>
          <Progress
            variant="water"
            className="mt-4 bg-(--track) [--water:var(--water-light)]"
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
            <p className="text-xs font-semibold text-sea-ink-soft">Today</p>
          </div>
          <ul className="mt-2 divide-y divide-(--line)">
            {recentSpending.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-3 py-2.5 text-sm font-semibold last:pb-0 sm:text-[0.9375rem]"
              >
                <span
                  className={`grid size-10 place-items-center rounded-full border border-(--line) shadow-[inset_0_1px_1px_var(--inset-glint)] ${item.tone}`}
                >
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
          <Wallet className="size-4.5 text-(--water-light)" />
          <span className="text-sea-ink-soft">All accounts</span>
          <strong className="ml-auto tabular-nums">
            {formatK(totalInAccounts)}
          </strong>
        </div>
      </GlassTile>
    </figure>
  )
}
