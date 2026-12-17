export const CLAIM_ACTIONS = ['give', 'receive', 'adjust'] as const
export const ADJUST_POLARITIES = [
  'toward_owed_to_you',
  'toward_you_owe',
] as const

export const LEGACY_DEBT_DIRECTIONS = ['you_owe', 'owed_to_you'] as const
export const LEGACY_CLAIM_ACTIONS = [
  'borrow',
  'lend',
  'repay',
  'collect',
] as const
export const LEGACY_ADJUST_POLARITIES = ['increase', 'decrease'] as const

export type ClaimAction = (typeof CLAIM_ACTIONS)[number]
export type AdjustPolarity = (typeof ADJUST_POLARITIES)[number]
export type LegacyDebtDirection = (typeof LEGACY_DEBT_DIRECTIONS)[number]
export type StoredClaimAction =
  ClaimAction | (typeof LEGACY_CLAIM_ACTIONS)[number]
export type StoredAdjustPolarity =
  AdjustPolarity | (typeof LEGACY_ADJUST_POLARITIES)[number]
export type DebtBalanceSide = 'you_owe' | 'owed_to_you' | 'settled'

export interface ClaimMovement {
  id?: string
  action: StoredClaimAction
  amount: number
  adjustPolarity?: StoredAdjustPolarity
  legacyDirection?: LegacyDebtDirection
}

export function roundDebtMoney(amount: number) {
  const rounded = Math.round(amount * 100) / 100
  return Object.is(rounded, -0) ? 0 : rounded
}

export function normalizeDebtOpeningBalance(
  openingBalance: number,
  legacyDirection?: LegacyDebtDirection,
) {
  if (legacyDirection === 'you_owe') {
    return roundDebtMoney(-Math.abs(openingBalance))
  }
  if (legacyDirection === 'owed_to_you') {
    return roundDebtMoney(Math.abs(openingBalance))
  }
  return roundDebtMoney(openingBalance)
}

export function normalizeClaimAction(action: StoredClaimAction): ClaimAction {
  if (action === 'give' || action === 'lend' || action === 'repay') {
    return 'give'
  }
  if (action === 'receive' || action === 'borrow' || action === 'collect') {
    return 'receive'
  }
  return 'adjust'
}

export function normalizeAdjustPolarity(
  polarity: StoredAdjustPolarity | undefined,
  legacyDirection?: LegacyDebtDirection,
): AdjustPolarity | undefined {
  if (polarity === 'toward_owed_to_you' || polarity === 'toward_you_owe') {
    return polarity
  }
  if (polarity === 'increase') {
    return legacyDirection === 'you_owe'
      ? 'toward_you_owe'
      : 'toward_owed_to_you'
  }
  if (polarity === 'decrease') {
    return legacyDirection === 'you_owe'
      ? 'toward_owed_to_you'
      : 'toward_you_owe'
  }
  return undefined
}

export function debtBalanceSide(balance: number): DebtBalanceSide {
  if (balance < 0) return 'you_owe'
  if (balance > 0) return 'owed_to_you'
  return 'settled'
}

/**
 * Picks the most likely next cash flow for a counterparty: if they owe you,
 * receiving is next; otherwise giving is next.
 */
export function defaultClaimAction(
  balance: number,
): Extract<ClaimAction, 'give' | 'receive'> {
  return balance > 0 ? 'receive' : 'give'
}

export function claimCashKind(action: StoredClaimAction): 'in' | 'out' | null {
  const normalized = normalizeClaimAction(action)
  if (normalized === 'receive') return 'in'
  if (normalized === 'give') return 'out'
  return null
}

export function claimForbidsAccount(action: StoredClaimAction) {
  return normalizeClaimAction(action) === 'adjust'
}

export function claimAllowsFromSavings(
  action: StoredClaimAction,
  hasAccount: boolean,
) {
  return normalizeClaimAction(action) === 'give' && hasAccount
}

export function assertDebtClaimMutable(
  archivedAt: number | undefined,
  action: 'edited' | 'deleted',
) {
  if (archivedAt !== undefined) {
    throw new Error(
      `Archived debt movements cannot be ${action}; unarchive the debt first`,
    )
  }
}

export function assertDebtOpeningBalanceMutable(
  archivedAt: number | undefined,
) {
  if (archivedAt !== undefined) {
    throw new Error(
      'Archived debts cannot change opening balance; unarchive the debt first',
    )
  }
}

/**
 * Signed balance convention (aligned with net worth):
 * - positive (> 0): owed to you
 * - negative (< 0): you owe
 * - zero (0): settled
 *
 * Giving money shifts the balance positive (+amount); receiving shifts it
 * negative (-amount).
 */
export function claimBalanceDelta(movement: ClaimMovement) {
  const action = normalizeClaimAction(movement.action)
  if (action === 'give') return roundDebtMoney(movement.amount)
  if (action === 'receive') return roundDebtMoney(-movement.amount)
  const polarity = normalizeAdjustPolarity(
    movement.adjustPolarity,
    movement.legacyDirection,
  )
  return polarity === 'toward_you_owe'
    ? roundDebtMoney(-movement.amount)
    : roundDebtMoney(movement.amount)
}

export function computeDebtBalance(
  openingBalance: number,
  movements: readonly ClaimMovement[],
  excludeId?: string,
) {
  return movements.reduce((sum, movement) => {
    if (excludeId !== undefined && movement.id === excludeId) return sum
    return roundDebtMoney(sum + claimBalanceDelta(movement))
  }, roundDebtMoney(openingBalance))
}

export function balanceAfterReplacement(
  currentBalance: number,
  next: ClaimMovement,
  previous?: ClaimMovement,
) {
  const withoutPrevious = previous
    ? roundDebtMoney(currentBalance - claimBalanceDelta(previous))
    : roundDebtMoney(currentBalance)
  return roundDebtMoney(withoutPrevious + claimBalanceDelta(next))
}

export function computeRunningHistory<
  T extends ClaimMovement & { occurredAt: number; createdAt?: number },
>(
  openingBalance: number,
  movements: readonly T[],
): Array<T & { balanceAfter: number }> {
  const chronological = [...movements].sort((left, right) => {
    if (left.occurredAt !== right.occurredAt) {
      return left.occurredAt - right.occurredAt
    }
    return (left.createdAt ?? 0) - (right.createdAt ?? 0)
  })
  let running = roundDebtMoney(openingBalance)
  const withBalances = chronological.map((movement) => {
    running = roundDebtMoney(running + claimBalanceDelta(movement))
    return { ...movement, balanceAfter: running }
  })
  return withBalances.reverse()
}

export function summarizeDebtFlows(movements: readonly ClaimMovement[]) {
  let totalGiven = 0
  let totalReceived = 0
  for (const movement of movements) {
    const action = normalizeClaimAction(movement.action)
    if (action === 'give') {
      totalGiven = roundDebtMoney(totalGiven + movement.amount)
    } else if (action === 'receive') {
      totalReceived = roundDebtMoney(totalReceived + movement.amount)
    }
  }
  return { totalGiven, totalReceived }
}

export function claimActionLabel(action: StoredClaimAction) {
  const normalized = normalizeClaimAction(action)
  if (normalized === 'give') return 'You gave'
  if (normalized === 'receive') return 'They gave'
  return 'Adjust'
}

export function adjustPolarityChipLabel(
  polarity: AdjustPolarity,
  currentBalance: number,
) {
  if (currentBalance < 0) {
    return polarity === 'toward_owed_to_you' ? 'You owe less' : 'You owe more'
  }
  if (currentBalance > 0) {
    return polarity === 'toward_owed_to_you' ? 'They owe more' : 'They owe less'
  }
  return polarity === 'toward_owed_to_you' ? 'They owe you' : 'You owe them'
}

export function claimAdjustDetail(
  polarity?: StoredAdjustPolarity,
  legacyDirection?: LegacyDebtDirection,
) {
  const normalized = normalizeAdjustPolarity(polarity, legacyDirection)
  if (normalized === 'toward_owed_to_you') return 'Toward owed to you'
  if (normalized === 'toward_you_owe') return 'Toward you owe'
  return undefined
}

export function claimFeedTitle(action: StoredClaimAction, debtName: string) {
  const normalized = normalizeClaimAction(action)
  if (normalized === 'give') return `Gave to ${debtName}`
  if (normalized === 'receive') return `Received from ${debtName}`
  return `Adjusted · ${debtName}`
}

export function formatDebtBalancePhrase(
  balance: number,
  formatAmount: (amount: number) => string,
  name?: string,
) {
  if (balance === 0) return 'Settled'
  const magnitude = formatAmount(Math.abs(balance))
  if (balance < 0) {
    return name ? `You owe ${name} ${magnitude}` : `You owe ${magnitude}`
  }
  return name ? `${name} owes you ${magnitude}` : `Owed to you ${magnitude}`
}

export function describeMovementPreview({
  currentBalance,
  nextBalance,
  action,
  amount,
  debtName,
  formatAmount,
}: {
  currentBalance: number
  nextBalance: number
  action: StoredClaimAction
  amount: number
  debtName?: string
  formatAmount: (value: number) => string
}): { verb: string; summary: string } {
  const normalized = normalizeClaimAction(action)
  const label = debtName?.trim() || 'them'

  if (amount <= 0) {
    const verb =
      normalized === 'adjust'
        ? 'Adjust'
        : normalized === 'give'
          ? currentBalance < 0
            ? 'Repay'
            : 'Lend'
          : currentBalance > 0
            ? 'Collect'
            : 'Borrow'
    return {
      verb,
      summary: formatDebtBalancePhrase(currentBalance, formatAmount, debtName),
    }
  }

  if (normalized === 'give') {
    if (currentBalance < 0 && nextBalance < 0) {
      return {
        verb: 'Repay',
        summary: `You owe ${formatAmount(Math.abs(currentBalance))} → You owe ${formatAmount(Math.abs(nextBalance))}`,
      }
    }
    if (currentBalance < 0 && nextBalance === 0) {
      return {
        verb: 'Pay off',
        summary: `You owe ${formatAmount(Math.abs(currentBalance))} → Settled`,
      }
    }
    if (currentBalance < 0 && nextBalance > 0) {
      return {
        verb: 'Give',
        summary: `Clears ${formatAmount(Math.abs(currentBalance))} you owed · ${label} will owe you ${formatAmount(nextBalance)}`,
      }
    }
    if (currentBalance === 0 && nextBalance > 0) {
      return {
        verb: 'Lend',
        summary: `Settled → ${label} will owe you ${formatAmount(nextBalance)}`,
      }
    }
    return {
      verb: 'Lend',
      summary: `${formatDebtBalancePhrase(currentBalance, formatAmount, debtName)} → ${formatAmount(nextBalance)}`,
    }
  }

  if (normalized === 'receive') {
    if (currentBalance > 0 && nextBalance > 0) {
      return {
        verb: 'Collect',
        summary: `${formatDebtBalancePhrase(currentBalance, formatAmount, debtName)} → ${formatAmount(nextBalance)}`,
      }
    }
    if (currentBalance > 0 && nextBalance === 0) {
      return {
        verb: 'Collect all',
        summary: `${formatDebtBalancePhrase(currentBalance, formatAmount, debtName)} → Settled`,
      }
    }
    if (currentBalance > 0 && nextBalance < 0) {
      return {
        verb: 'Receive',
        summary: `Clears ${formatAmount(currentBalance)} owed to you · You’ll owe ${label} ${formatAmount(Math.abs(nextBalance))}`,
      }
    }
    if (currentBalance === 0 && nextBalance < 0) {
      return {
        verb: 'Borrow',
        summary: `Settled → You’ll owe ${label} ${formatAmount(Math.abs(nextBalance))}`,
      }
    }
    return {
      verb: 'Borrow',
      summary: `You owe ${formatAmount(Math.abs(currentBalance))} → You owe ${formatAmount(Math.abs(nextBalance))}`,
    }
  }

  return {
    verb: 'Adjust',
    summary: `${formatDebtBalancePhrase(currentBalance, formatAmount, debtName)} → ${formatDebtBalancePhrase(nextBalance, formatAmount, debtName)}`,
  }
}

export function sortDebtsByBalance<T extends { balance: number; name: string }>(
  debts: T[],
) {
  return [...debts].sort((left, right) => {
    const magnitudeDiff = Math.abs(right.balance) - Math.abs(left.balance)
    if (magnitudeDiff !== 0) {
      return magnitudeDiff
    }
    return left.name.localeCompare(right.name, 'en', { sensitivity: 'base' })
  })
}
