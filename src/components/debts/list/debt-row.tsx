import { Link } from '@tanstack/react-router'
import {
  ArchiveRestore,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  CircleCheck,
} from 'lucide-react'

import { debtBalanceSide } from '../../../../shared/claim'
import { Bead, PebbleRow } from '#/components/debts/glass-list'
import { Button } from '#/components/ui/button'
import { useMoneyFormat } from '#/lib/use-transaction-currency'
import { cn } from '#/lib/utils'

import type { Debt } from '#/lib/app-data'

/** One debt: net balance state, name, amount, and restore when archived. */
export function DebtRow({
  debt,
  onRestore,
}: {
  debt: Debt
  onRestore: (debt: Debt) => void
}) {
  const money = useMoneyFormat()
  const side = debtBalanceSide(debt.balance)
  const Icon =
    side === 'you_owe'
      ? ArrowUpRight
      : side === 'owed_to_you'
        ? ArrowDownLeft
        : CircleCheck

  return (
    <PebbleRow>
      <Link
        to="/app/debts/$debtId"
        params={{ debtId: debt.id }}
        className="group flex min-w-0 flex-1 items-center gap-2 rounded-[inherit] p-3 sm:gap-4 sm:p-4 no-underline outline-none focus-visible:outline-2 focus-visible:outline-lagoon focus-visible:outline-solid"
      >
        <Bead
          color={
            debt.archived
              ? 'var(--sea-ink-soft)'
              : side === 'you_owe'
                ? 'var(--coral)'
                : side === 'owed_to_you'
                  ? 'var(--palm)'
                  : 'var(--lagoon)'
          }
        >
          <Icon className="size-[1.125rem]" />
        </Bead>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-sea-ink">
            {debt.name}
          </span>
          <span className="block text-[0.8rem] text-sea-ink-soft">
            {side === 'you_owe'
              ? 'You owe'
              : side === 'owed_to_you'
                ? 'Owed to you'
                : 'Settled'}
          </span>
        </span>
        <span
          className={cn(
            'max-w-[48%] text-right text-base font-bold tabular-nums [overflow-wrap:anywhere] sm:text-lg',
            debt.archived || side === 'settled'
              ? 'text-sea-ink-soft'
              : side === 'you_owe'
                ? 'text-[color-mix(in_oklab,var(--coral-deep),var(--sea-ink)_28%)]'
                : 'text-palm',
          )}
        >
          {money(Math.abs(debt.balance))}
        </span>
        {!debt.archived && (
          <ChevronRight className="size-4 shrink-0 text-sea-ink-soft transition-transform group-hover:translate-x-0.5" />
        )}
      </Link>
      {debt.archived && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mr-2 text-lagoon-deep"
          aria-label={`Restore ${debt.name}`}
          onClick={() => onRestore(debt)}
        >
          <ArchiveRestore className="size-4" />
        </Button>
      )}
    </PebbleRow>
  )
}
