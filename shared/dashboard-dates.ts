import { BLANTYRE_UTC_OFFSET_MS } from './cycle-period.ts'

// The same timestamps must produce identical text on the server and client.
function formatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-GB', {
    ...options,
    timeZone: 'Africa/Blantyre',
  })
}

export const cycleDateFormat = formatter({ day: 'numeric', month: 'short' })
export const greetingDateFormat = formatter({
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

const dayLabelFormat = formatter({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const dayLabelWithYearFormat = formatter({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function transactionDayLabel(occurredAt: number, now: number) {
  // Blantyre has no daylight saving. Compare local calendar days, not elapsed hours.
  const localDate = occurredAt + BLANTYRE_UTC_OFFSET_MS
  const localNow = now + BLANTYRE_UTC_OFFSET_MS
  const daysAgo =
    Math.floor(localNow / 86_400_000) - Math.floor(localDate / 86_400_000)
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'

  const format =
    new Date(localDate).getUTCFullYear() === new Date(localNow).getUTCFullYear()
      ? dayLabelFormat
      : dayLabelWithYearFormat
  return format.format(occurredAt).replace(',', '')
}
