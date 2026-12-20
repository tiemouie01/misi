import { getCyclePeriod } from './cycle-period.ts'
import type { ExpenseTemplate } from './one-tap-recents.ts'

const HOUR = 3_600_000

function contextAt(time: number, paydayDay?: number) {
  const local = new Date(time + 2 * HOUR) // Africa/Blantyre, UTC+2 year-round
  const cycle = getCyclePeriod(time, paydayDay)
  return {
    weekday: local.getUTCDay(),
    hour: local.getUTCHours(),
    third: Math.floor(
      (3 * (time - cycle.startsAt)) / (cycle.endsAt + 1 - cycle.startsAt),
    ),
  }
}

export function suggestionHeading(time: number) {
  const hour = new Date(time + 2 * HOUR).getUTCHours()
  if (hour < 5 || hour >= 21) return 'Night suggestions'
  if (hour < 12) return 'Morning suggestions'
  if (hour < 17) return 'Afternoon suggestions'
  return 'Evening suggestions'
}

/** Null preserves the ordinary recents until a routine has repeated across days. */
export function contextualTemplates(
  templates: readonly ExpenseTemplate[],
  now: number,
  paydayDay?: number,
) {
  const current = contextAt(now, paydayDay)
  const ranked = templates.map((template) => {
    const times = (template.occurrences ?? []).filter((time) => time <= now)
    const days = new Set(
      times.map((time) => Math.floor((time + 2 * HOUR) / (24 * HOUR))),
    )
    let affinity = 0
    let logged = false
    for (const time of times) {
      const past = contextAt(time, paydayDay)
      const hours = Math.abs(past.hour - current.hour)
      if (now - time < 3 * HOUR) logged = true
      if (Math.min(hours, 24 - hours) <= 1) affinity += 4
      if (past.weekday === current.weekday) affinity += 2
      if (past.third === current.third) affinity += 1
    }
    // Log frequency keeps a regular lunch from crowding out a morning fare.
    // A short cooldown lets the same commute return later in the day.
    const score =
      Math.log2(1 + times.length) + affinity / Math.max(3, times.length)
    return { template, score, logged, days: days.size }
  })
  if (!ranked.some((item) => item.days >= 3)) return null
  return ranked
    .filter((item) => item.days > 0)
    .sort((a, b) => Number(a.logged) - Number(b.logged) || b.score - a.score)
    .map((item) => item.template)
}
