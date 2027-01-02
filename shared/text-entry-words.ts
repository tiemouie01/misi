import { MAX_CALCULATOR_AMOUNT } from './calculator.ts'
import { BLANTYRE_UTC_OFFSET_MS } from './cycle-period.ts'
import type { DraftCurrency } from './transaction-draft.ts'

const DAY_MS = 86_400_000

/** One typed word. Reading the text marks each word with what it was used for. */
export type Word = {
  /** As typed, without surrounding punctuation. */
  text: string
  /** Lowercase, for matching. */
  key: string
  use: 'free' | 'amount' | 'date' | 'account' | 'cue'
  /** Part of a saved name, so its digits and weekdays mean nothing else. */
  named: boolean
}

export const SEPARATORS = new Set([',', ';', 'and', 'then', 'plus'])

/** Small words that join the others. Dropped only at the ends of a phrase. */
export const GLUE = new Set([
  ...SEPARATORS,
  ...['a', 'an', 'the', 'my', 'i', 'we', 'for', 'at', 'on', 'in', 'to'],
  ...['from', 'by', 'with', 'via', 'using', 'through', 'into', 'of'],
])

const isDigit = (char: string | undefined) =>
  char !== undefined && char >= '0' && char <= '9'

export function splitWords(input: string): Word[] {
  const text = input
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[;\n\r]/g, ' ; ')
    // A comma between digits groups them. Any other comma separates words.
    .replace(/,/g, (comma, at: number, all: string) =>
      isDigit(all[at - 1]) && isDigit(all[at + 1]) ? comma : ' , ',
    )
  const words: Word[] = []
  for (const raw of text.split(/[\s\p{Cc}]+/u)) {
    // Brackets around a number can mean a negative, so they stay on it.
    const bracketed = /^\(.*\p{N}/u.test(raw)
    const trimmed = raw
      .replace(bracketed ? /^["“”]+/ : /^["“”'[{(<]+/, '')
      .replace(bracketed ? /["“”.!?:…]+$/ : /["“”'\]})>.!?:…]+$/, '')
    if (!trimmed || trimmed === '-' || trimmed === '/') continue
    const key = trimmed.toLowerCase()
    words.push({
      text: trimmed,
      key: key === '&' ? 'and' : key === '+' ? 'plus' : key,
      use: 'free',
      named: false,
    })
  }
  return words
}

const CURRENCY_WORDS = new Map<string, DraftCurrency>([
  ['k', 'MWK'],
  ['mk', 'MWK'],
  ['mwk', 'MWK'],
  ['kwacha', 'MWK'],
  ['$', 'USD'],
  ['us$', 'USD'],
  ['usd', 'USD'],
  ['dollar', 'USD'],
  ['dollars', 'USD'],
])
const PREFIXES = new Set(['k', 'mk', 'mwk', 'kwacha', '$', 'us$', 'usd'])
const SCALES = new Map([
  ['k', 'k'],
  ['thousand', 'k'],
  ['million', 'm'],
])
/** Money Misi has no accounts for. Never read as kwacha or dollars. */
const FOREIGN = new Set([
  ...['zar', 'rand', 'rands', 'gbp', 'pound', 'pounds', 'eur', 'euro'],
  ...['euros', 'kes', 'tzs', 'zmw', 'mzn', 'bwp', 'cny', 'inr'],
])

export type ReadAmount = {
  start: number
  end: number
  /** Missing when the number is not a usable amount. */
  value?: number
  currency?: DraftCurrency
  /** Two currencies, or one Misi has no accounts for. */
  currencyUnclear?: boolean
}

type NumberParts = Omit<ReadAmount, 'start' | 'end'>

/** Null when the word is not a number, such as "lunch", "5kg" or "3rd". */
export function readNumber(key: string): NumberParts | null {
  if (!/\p{N}/u.test(key) || /^#|%$|^\d{1,2}:\d{2}(am|pm)?$/.test(key))
    return null
  const prefix = /^(us\$|usd|mwk|mk|k|\$)(?=[-+.\d])/.exec(key)?.[1]
  const rest = prefix ? key.slice(prefix.length) : key
  if (/^\p{L}/u.test(rest)) return null

  const digits = /^[\d.,]+/.exec(rest)?.[0]
  if (!digits) return {}
  const tail = rest.slice(digits.length)
  const suffix =
    /^(k|m)?(mwk|mk|kwacha|us\$|usd|\$|dollars?)?$/.exec(tail) ?? undefined
  if (!suffix) {
    if (FOREIGN.has(tail)) {
      return { ...amountValue(digits, ''), currencyUnclear: true }
    }
    return !prefix && /^\p{L}+$/u.test(tail) ? null : {}
  }

  const [, scale = '', unit] = suffix
  const before = prefix ? CURRENCY_WORDS.get(prefix) : undefined
  const after = unit ? CURRENCY_WORDS.get(unit) : undefined
  return {
    ...amountValue(digits, scale),
    ...(before && after && before !== after
      ? { currencyUnclear: true }
      : { currency: before ?? after }),
  }
}

function amountValue(digits: string, scale: string): { value?: number } {
  const [whole, fraction = '', ...extra] = digits.split('.')
  const plain = /^\d+$/.test(whole) && !/^0\d/.test(whole)
  const grouped = /^[1-9]\d{0,2}(,\d{3})+$/.test(whole)
  // Extra decimals would round the amount, so "1.500" is not read as 1.5.
  const decimals = scale === 'm' ? 6 : scale === 'k' ? 3 : 2
  if (
    (!plain && !grouped) ||
    extra.length > 0 ||
    (digits.includes('.') && !/^\d+$/.test(fraction)) ||
    fraction.length > decimals
  )
    return {}
  const times = scale === 'm' ? 1_000_000 : scale === 'k' ? 1000 : 1
  const value =
    Math.round(Number(digits.replaceAll(',', '')) * times * 100) / 100
  return value > 0 && value <= MAX_CALCULATOR_AMOUNT ? { value } : {}
}

/** Marks every number and the currency words beside it. */
export function takeAmounts(words: Word[]): ReadAmount[] {
  const usable = (index: number) =>
    index >= 0 &&
    index < words.length &&
    words[index].use === 'free' &&
    !words[index].named
  const amounts: ReadAmount[] = []
  for (let index = 0; index < words.length; index++) {
    if (!usable(index) || !readNumber(words[index].key)) continue
    let start = index
    let end = index
    let key = words[index].key
    let foreign = false
    if (usable(end + 1) && /[\d.,]$/.test(key)) {
      const scale = SCALES.get(words[end + 1].key)
      if (scale) {
        key += scale
        end++
      }
    }
    if (usable(end + 1)) {
      const next = words[end + 1].key
      if (FOREIGN.has(next)) {
        foreign = true
        end++
      } else if (next !== 'k' && CURRENCY_WORDS.has(next)) {
        key += next
        end++
      }
    }
    if (usable(start - 1)) {
      const previous = words[start - 1].key
      if (FOREIGN.has(previous)) {
        foreign = true
        start--
      } else if (PREFIXES.has(previous)) {
        key = (previous === 'kwacha' ? 'mwk' : previous) + key
        start--
      }
    }
    for (let at = start; at <= end; at++) words[at].use = 'amount'
    amounts.push({
      start,
      end,
      ...(readNumber(key) ?? {}),
      ...(foreign ? { currency: undefined, currencyUnclear: true } : {}),
    })
    index = end
  }
  return amounts
}

/** Currency words that no number claimed, as in "20 for a taxi, USD". */
export function takeStrayCurrency(words: Word[]) {
  const stray = words.filter(
    (word) =>
      word.use === 'free' &&
      !word.named &&
      word.key !== 'k' &&
      (CURRENCY_WORDS.has(word.key) || FOREIGN.has(word.key)),
  )
  for (const word of stray) word.use = 'amount'
  return stray
}

const WEEKDAYS = new Map(
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    .flatMap((name, day): [string, number][] => [
      [name, day],
      [name.slice(0, 3), day],
    ])
    .concat([
      ['tues', 2],
      ['thur', 4],
      ['thurs', 4],
    ]),
)
const MONTHS = new Map(
  [
    ...['january', 'february', 'march', 'april', 'may', 'june', 'july'],
    ...['august', 'september', 'october', 'november', 'december'],
  ]
    .flatMap((name, month): [string, number][] => [
      [name, month],
      [name.slice(0, 3), month],
    ])
    .concat([['sept', 8]]),
)
const PARTS_OF_DAY = new Set(['morning', 'afternoon', 'evening', 'night'])
const PERIODS = new Set(['week', 'weekend', 'month', 'year', 'night'])
const ORDINAL = /^(\d{1,2})(st|nd|rd|th)$/
const YESTERDAY = -1

export const blantyreDay = (time: number) =>
  Math.floor((time + BLANTYRE_UTC_OFFSET_MS) / DAY_MS)

/**
 * Noon in Blantyre, the time Quick Add gives a date picked on the calendar.
 * It is the same calendar day for devices from UTC−10 to UTC+13.
 */
export const blantyreNoon = (day: number) =>
  day * DAY_MS + DAY_MS / 2 - BLANTYRE_UTC_OFFSET_MS

function dayOf(year: number, month: number, date: number) {
  const time = Date.UTC(year, month, date)
  return new Date(time).getUTCDate() === date &&
    new Date(time).getUTCMonth() === month
    ? time / DAY_MS
    : null
}

/** The last such date, or null if it is unclear which year was meant. */
function lastDayMonth(today: number, month: number, date: number) {
  const year = new Date(today * DAY_MS).getUTCFullYear()
  let past: number | null = null
  let next: number | null = null
  // Eight years always hold a 29 February, even around 2100.
  for (let offset = 0; offset <= 8; offset++) {
    const before = dayOf(year - offset, month, date)
    const after = dayOf(year + offset, month, date)
    if (past === null && before !== null && before <= today) past = before
    if (next === null && after !== null && after > today) next = after
  }
  if (past === null || next === null) return null
  // On 29 December, "30 Dec" is more likely a slip than a year ago.
  return today - past <= next - today ? past : null
}

/**
 * Marks the words that give a date. `day` counts days since 1970 in Blantyre
 * and is null when there is a date but it is unclear or in the future.
 */
export function takeDate(
  words: Word[],
  now: number,
  options: {
    isAccountWord: (key: string) => boolean
    /** Positions where a bare weekday would be someone's name. */
    isPersonSlot: (index: number) => boolean
  },
): { typed: string; day: number | null } | null {
  const today = blantyreDay(now)
  const year = new Date(today * DAY_MS).getUTCFullYear()
  const found: (number | null)[] = []
  const typed: string[] = []
  const at = (index: number) =>
    index >= 0 &&
    index < words.length &&
    words[index].use === 'free' &&
    !words[index].named
      ? words[index].key
      : undefined
  const take = (start: number, end: number, day: number | null) => {
    typed.push(
      words
        .slice(start, end + 1)
        .map((word) => word.text)
        .join(' '),
    )
    // "on" and "the" belong to the date once the date is understood.
    while (at(start - 1) === 'the' || at(start - 1) === 'on') start--
    for (let index = start; index <= end; index++) words[index].use = 'date'
    found.push(day !== null && day > today ? null : day)
    return end
  }

  for (let index = 0; index < words.length; index++) {
    const key = at(index)
    if (key === undefined) continue
    const next = at(index + 1)
    const previous = at(index - 1)

    if (key === 'day' && next === 'before' && at(index + 2) === 'yesterday') {
      index = take(index, index + 2, today - 2)
      continue
    }
    if (key === 'yesterday' || key === 'today') {
      const part = next !== undefined && PARTS_OF_DAY.has(next) ? 1 : 0
      index = take(
        index,
        index + part,
        key === 'today' ? today : today + YESTERDAY,
      )
      continue
    }
    if (key === 'tonight' || key === 'tomorrow') {
      index = take(index, index, key === 'tonight' ? today : null)
      continue
    }
    if ((key === 'last' || key === 'next' || key === 'this') && next) {
      const weekday = WEEKDAYS.get(next)
      if (weekday !== undefined) {
        index = take(
          index,
          index + 1,
          key === 'last' ? lastWeekday(today - 1, weekday) : null,
        )
        continue
      }
      if (key === 'this' && PARTS_OF_DAY.has(next)) {
        index = take(index, index + 1, today)
        continue
      }
      if (PERIODS.has(next)) {
        index = take(index, index + 1, null)
        continue
      }
    }
    // "3 days ago", "a week ago"
    const count = key === 'a' ? 1 : /^\d{1,2}$/.test(key) ? Number(key) : 0
    if (count > 0 && next && at(index + 2) === 'ago') {
      const unit = /^days?$/.test(next) ? 1 : /^weeks?$/.test(next) ? 7 : null
      index = take(index, index + 2, unit && today - count * unit)
      continue
    }
    // "12 Dec", "12th of December 2025", "Dec 12"
    const dayMonth = readDayMonth(index)
    if (dayMonth) {
      const { date, month } = dayMonth
      let { end } = dayMonth
      const typedYear = Number(at(end + 1))
      let day: number | null
      if (typedYear >= year - 1 && typedYear <= year + 1) {
        end++
        day = dayOf(typedYear, month, date)
      } else {
        day = lastDayMonth(today, month, date)
      }
      index = take(index, end, day)
      continue
    }
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
    if (iso) {
      const [, y, m, d] = iso.map(Number)
      index = take(index, index, dayOf(y, m - 1, d))
      continue
    }
    // 5/12 is May in some places and December in others.
    if (
      /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(key) ||
      /^\d{1,2}([-.])\d{1,2}\1\d{2,4}$/.test(key) ||
      (ORDINAL.test(key) && (previous === 'the' || previous === 'on'))
    ) {
      index = take(index, index, null)
      continue
    }

    const weekday = WEEKDAYS.get(key)
    if (weekday === undefined) continue
    if (previous !== 'on' && options.isPersonSlot(index)) continue
    const phraseEnds =
      next === undefined ||
      GLUE.has(next) ||
      readNumber(next) !== null ||
      PREFIXES.has(next) ||
      options.isAccountWord(next)
    if (previous === 'on' || phraseEnds) {
      index = take(index, index, lastWeekday(today, weekday))
    } else if (key.length > 5) {
      // "Friday lunch" could be a date or a name. Keep the word and ask.
      found.push(null)
      typed.push(words[index].text)
    }
  }

  if (found.length === 0) return null
  const [day] = found
  return {
    typed: typed.join(' '),
    day: found.every((other) => other === day) ? day : null,
  }

  function readDayMonth(index: number) {
    const dateAt = (position: number) => {
      const key = at(position) ?? ''
      const digits = /^\d{1,2}$/.test(key) ? key : ORDINAL.exec(key)?.[1]
      const date = Number(digits)
      return date >= 1 && date <= 31 ? date : null
    }
    const date = dateAt(index)
    if (date !== null) {
      const end = at(index + 1) === 'of' ? index + 2 : index + 1
      const month = MONTHS.get(at(end) ?? '')
      return month === undefined ? null : { date, month, end }
    }
    const month = MONTHS.get(at(index) ?? '')
    const after = dateAt(index + 1)
    return month === undefined || after === null
      ? null
      : { date: after, month, end: index + 1 }
  }
}

/** The latest `weekday` on or before `from`. */
function lastWeekday(from: number, weekday: number) {
  // Day 0, 1 January 1970, was a Thursday.
  return from - ((((from + 4 - weekday) % 7) + 7) % 7)
}
