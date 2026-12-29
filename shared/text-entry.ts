import { normalizeAlias } from './expense-aliases.ts'
import { correctedTarget } from './expense-rules.ts'
import {
  GLUE,
  SEPARATORS,
  blantyreDay,
  blantyreNoon,
  readNumber,
  splitWords,
  takeAmounts,
  takeDate,
  takeStrayCurrency,
} from './text-entry-words.ts'
import type { ClaimAction } from './claim.ts'
import type { ExpenseTarget } from './expense-aliases.ts'
import type { CategoryRule } from './expense-rules.ts'
import type { ReadAmount, Word } from './text-entry-words.ts'
import type {
  ClaimDraft,
  DraftCurrency,
  DraftField,
  ExpenseDraft,
  IncomeDraft,
  TransactionDraft,
  TransferDraft,
} from './transaction-draft.ts'

/** Long enough for one sentence. Longer text is refused, never cut short. */
export const MAX_TEXT_ENTRY_LENGTH = 200

export interface TextEntryContext {
  now: number
  requestId: string
  accounts: readonly {
    id: string
    name: string
    currency: DraftCurrency
    archived: boolean
  }[]
  categories: readonly {
    key: string
    name: string
    isSystem: boolean
    archived: boolean
  }[]
  aliases?: readonly (ExpenseTarget & { alias: string })[]
  templates?: readonly ExpenseTarget[]
  /** Category preferences the user has accepted. */
  rules?: readonly CategoryRule[]
  incomeSources?: readonly { id: string; name: string }[]
  debts?: readonly { id: string; name: string; archived: boolean }[]
}

export type TextEntryFailure =
  | 'empty'
  | 'too-long'
  /** Looks like more than one transaction. */
  | 'several'
  /** Could be more than one type, such as a gift or a loan. */
  | 'unclear-type'
  | 'not-understood'

export type TextEntryResult =
  | {
      ok: true
      draft: TransactionDraft
      /** The words behind an unresolved field, to show beside it. */
      typed: Partial<Record<DraftField, string>>
    }
  | { ok: false; reason: TextEntryFailure }

/** A typed amount as keypad digits, in the currency it was typed in. */
export type TextAmount = {
  digits: string
  /** Missing for plain digits until an account is chosen. */
  currency?: DraftCurrency
}

/**
 * Moves a typed amount to an account, or to a debt, which is always in MWK.
 * The keypad reads its digits in that currency. Digits typed in another one
 * are held back for the user to enter again. They are never converted, and
 * come back if the user returns to their currency.
 */
export function carryTextAmount(
  amount: TextAmount,
  to: DraftCurrency | undefined,
): { amount: TextAmount; digits: string; clashes: boolean } {
  const clashes = Boolean(to && amount.currency && amount.currency !== to)
  return {
    amount: { ...amount, currency: amount.currency ?? to },
    digits: clashes ? '' : amount.digits,
    clashes,
  }
}

type Account = TextEntryContext['accounts'][number]
type ClaimVerb = 'lend' | 'borrow' | 'repay' | 'repayment'
type Phrase = { start: number; end: number }
type Mention = Phrase & {
  accounts: Account[]
  /** A joining word before it, such as "from" or "at". */
  preposition?: string
}

const TRANSFER_WORDS = new Set(['transfer', 'transferred', 'move', 'moved'])
const FEE_WORDS = new Set(['fee', 'fees', 'charge', 'charges', 'cost', 'costs'])
const INCOME_WORDS = new Set([
  ...['received', 'receive', 'salary', 'wages', 'wage', 'earned'],
])
const CLAIM_WORDS = new Map<string, ClaimVerb>([
  ...['lend', 'lent', 'loaned'].map((word) => [word, 'lend'] as const),
  ...['borrow', 'borrowed'].map((word) => [word, 'borrow'] as const),
  ...['repay', 'repaid'].map((word) => [word, 'repay'] as const),
  ['repayment', 'repayment'],
])
const SPENDING_WORDS = new Set(['paid', 'pay', 'spent', 'spend', 'bought'])
const MOVING_WORDS = new Set([
  ...['sent', 'send', 'withdrew', 'withdraw', 'deposited', 'deposit'],
])
/** Money may have gone either way, or may be a debt. Ask instead. */
const UNCLEAR_WORDS = new Set([
  ...MOVING_WORDS,
  ...['gave', 'give', 'given', 'refund', 'refunded', 'returned', 'owe'],
  ...['owes', 'owed', 'loan', 'debt', 'sold', 'income', 'collected', 'me'],
])
const NEGATIONS = new Set(['not', 'never', "didn't", "don't", 'didnt', 'dont'])

/** Too common to tell one account from another. */
const GENERIC_ACCOUNT_WORDS = new Set([
  ...['bank', 'money', 'account', 'wallet', 'card', 'mobile', 'savings'],
  ...['current', 'main'],
])
const EXPENSE_PREPOSITIONS = new Set([
  ...['from', 'on', 'with', 'using', 'via', 'by', 'in', 'through'],
])
const DEPOSIT_PREPOSITIONS = new Set(['into', 'to', 'in', 'on', 'via'])
const NEUTRAL_PREPOSITIONS = new Set(['with', 'using', 'via', 'on', 'through'])

/** Splits a saved name the same way as typed text. */
const nameKeys = (name: string) => splitWords(name).map((word) => word.key)
const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((key, at) => key === right[at])
const unique = <T>(items: readonly T[]) => [...new Set(items)]

/**
 * Reads one typed transaction against data the app has already loaded. Fixed
 * rules only: no network, no model and no writes. Anything it cannot settle
 * is left out of the draft and listed in `unresolved`.
 */
export function parseTextEntry(
  text: string,
  context: TextEntryContext,
): TextEntryResult {
  if (text.length > MAX_TEXT_ENTRY_LENGTH)
    return { ok: false, reason: 'too-long' }
  const words = splitWords(text)
  if (!words.some((word) => /[\p{L}\p{N}]/u.test(word.key)))
    return { ok: false, reason: 'empty' }

  const accounts = context.accounts.filter((account) => !account.archived)
  const debts = (context.debts ?? []).filter((debt) => !debt.archived)
  const sources = context.incomeSources ?? []
  const categories = context.categories.filter(
    (category) => !category.archived && !category.isSystem,
  )
  const usable = (target: ExpenseTarget) =>
    accounts.some((account) => account.id === target.accountId) &&
    categories.some((category) => category.key === target.categoryId)
  const aliases = (context.aliases ?? []).filter(usable)
  const templates = (context.templates ?? []).filter(usable)

  protectNames(words, [
    ...accounts.map((item) => item.name),
    ...aliases.map((item) => item.alias),
    ...templates.map((item) => item.payee),
    ...sources.map((item) => item.name),
    ...debts.map((item) => item.name),
    ...categories.map((item) => item.name),
  ])

  const isFree = (at: number) =>
    at >= 0 && at < words.length && words[at].use === 'free'
  const keyAt = (at: number) => (isFree(at) ? words[at].key : undefined)
  const plainAt = (at: number) =>
    isFree(at) && !words[at].named ? words[at].key : undefined
  const has = (set: ReadonlySet<string>) =>
    words.some((_, at) => set.has(plainAt(at) ?? ''))
  const typedText = (items: readonly Word[]) =>
    items
      .map((word) => word.text)
      .join(' ')
      .replace(/ ([,;])/g, '$1')

  // 1. What kind of transaction is it?
  const claims = findClaimVerbs(words, plainAt)
  const transferAt = words.findIndex(
    (_, at) =>
      TRANSFER_WORDS.has(plainAt(at) ?? '') &&
      !FEE_WORDS.has(plainAt(at + 1) ?? ''),
  )
  const gotPaid = words.findIndex(
    (_, at) => plainAt(at) === 'got' && plainAt(at + 1) === 'paid',
  )
  const isIncome = gotPaid >= 0 || has(INCOME_WORDS)
  const families =
    Number(claims.length > 0) + Number(transferAt >= 0) + Number(isIncome)
  const says = (key: string) => words.some((_, at) => plainAt(at) === key)
  if (
    has(NEGATIONS) ||
    families > 1 ||
    claims.length > 1 ||
    (isIncome && gotPaid < 0 && has(SPENDING_WORDS)) ||
    (isIncome && says('me'))
  )
    return { ok: false, reason: 'unclear-type' }
  const claim = claims.at(0)

  // 2. Dates and amounts.
  const accountWords = new Set(
    accounts.flatMap((account) =>
      nameKeys(account.name).filter((key) => !GENERIC_ACCOUNT_WORDS.has(key)),
    ),
  )
  const date = takeDate(words, context.now, {
    isAccountWord: (key) => accountWords.has(key),
    isPersonSlot: (at) =>
      claim !== undefined &&
      (at === claim.at + 1 ||
        ['to', 'from', 'by'].includes(plainAt(at - 1) ?? '')),
  })
  const amounts = takeAmounts(words)

  // 3. Accounts named in the text.
  const mentions = findAccounts(words, accounts, keyAt)

  const unresolved: DraftField[] = []
  const typed: Partial<Record<DraftField, string>> = {}
  const flag = (field: DraftField, from?: string) => {
    if (!unresolved.includes(field)) unresolved.push(field)
    if (from) typed[field] ??= from
  }
  const phraseText = ({ start, end }: Phrase) =>
    typedText(words.slice(start, end + 1))
  /** Uses up an account's words, along with the "from" or "on" before it. */
  const take = (mention: Mention) => {
    let start = mention.start
    while (['my', 'the'].includes(keyAt(start - 1) ?? '')) start--
    if (mention.preposition) start--
    for (let at = start; at <= mention.end; at++) words[at].use = 'account'
  }
  /** Settles one account from the places it could have been named. */
  const settleAccount = (
    field: 'account' | 'toAccount',
    candidates: readonly Mention[],
  ) => {
    candidates.forEach(take)
    const ids = candidates.map((mention) =>
      mention.accounts.length === 1 ? mention.accounts[0].id : null,
    )
    if (ids.length > 0 && ids[0] !== null && unique(ids).length === 1)
      return accounts.find((account) => account.id === ids[0])
    flag(field, candidates.map(phraseText).join(', '))
    return undefined
  }
  /** On its own, rather than the start of a longer name like "Cash Power". */
  const standsAlone = (mention: Mention) => {
    const next = keyAt(mention.end + 1)
    return (
      next === undefined ||
      next === ',' ||
      next === ';' ||
      /^\d/.test(next) ||
      (GLUE.has(next) && !SEPARATORS.has(next)) ||
      mentions.some((other) => other.start === mention.end + 1)
    )
  }
  const namedWith = (prepositions: ReadonlySet<string>) =>
    mentions.filter((mention) =>
      mention.preposition === undefined
        ? standsAlone(mention)
        : prepositions.has(mention.preposition),
    )

  const base = {
    requestId: context.requestId,
    source: 'text' as const,
    unresolved,
  }

  let strayCurrency: Word[] | undefined
  /** Amount, currency and date, checked against the chosen account. */
  const settleBasics = (account: Account | undefined, only?: DraftCurrency) => {
    const stray = (strayCurrency ??= takeStrayCurrency(words))
    const amount = amounts.length === 1 ? amounts[0] : undefined
    const value = says('each') ? undefined : amount?.value
    const amountText = amounts.map(phraseText).join(' ')
    if (value === undefined) flag('amount', amountText)
    const expected = only ?? account?.currency
    const currency = amount?.currency ?? expected
    const unclear = Boolean(amount?.currencyUnclear) || stray.length > 0
    if (
      value !== undefined &&
      (unclear || (expected && currency !== expected))
    ) {
      flag('currency', [amountText, typedText(stray)].filter(Boolean).join(' '))
    }
    if (date?.day === null) flag('date', date.typed)
    return {
      ...base,
      amount: value,
      currency: unclear ? undefined : currency,
      occurredAt:
        date?.day === null
          ? undefined
          : date === null || date.day === blantyreDay(context.now)
            ? context.now
            : blantyreNoon(date.day),
    }
  }
  /** Words nothing else used, without the small words at either end. */
  const leftover = (from?: number) => {
    const items = words.filter(
      (word, at) => word.use === 'free' && (from === undefined || at >= from),
    )
    while (items.length > 0 && isEdgeWord(items[0])) items.shift()
    while (items.length > 0 && isEdgeWord(items[items.length - 1])) items.pop()
    return items
  }

  if (looksLikeSeveral(words, amounts, mentions))
    return { ok: false, reason: 'several' }

  // 4. Transfers. "Sent" and "withdrew" count only between two accounts.
  const fromMentions = mentions.filter((item) => item.preposition === 'from')
  const toMentions = mentions.filter(
    (item) => item.preposition === 'to' || item.preposition === 'into',
  )
  const moves =
    families === 0 &&
    has(MOVING_WORDS) &&
    fromMentions.length > 0 &&
    toMentions.length > 0
  if (families === 0 && !moves && has(UNCLEAR_WORDS))
    return { ok: false, reason: 'unclear-type' }
  if (transferAt >= 0 || moves) {
    words.forEach((word, at) => {
      const key = plainAt(at) ?? ''
      if (TRANSFER_WORDS.has(key) || (moves && MOVING_WORDS.has(key)))
        word.use = 'cue'
    })
    // "NBS to Airtel" names the source just as clearly as "from NBS".
    const sourceMentions =
      fromMentions.length > 0 || toMentions.length !== 1
        ? fromMentions
        : mentions.filter(
            (item) =>
              item.preposition === undefined &&
              item.end + 2 === toMentions[0].start,
          )
    const from = settleAccount('account', sourceMentions)
    const to = settleAccount('toAccount', toMentions)
    if (from && to && from.id === to.id) flag('toAccount', to.name)
    const draft: TransferDraft = {
      ...settleBasics(from),
      type: 'transfer',
      accountId: from?.id,
      toAccountId: to && to.id !== from?.id ? to.id : undefined,
      note: typedText(leftover()) || undefined,
    }
    return { ok: true, draft, typed }
  }

  // 5. Debts.
  if (claim) {
    const read = readClaim(words, claim, mentions, plainAt)
    words[claim.at].use = 'cue'
    if (claim.backAt !== undefined) words[claim.backAt].use = 'cue'
    for (const at of read.pronouns) words[at].use = 'cue'

    let debtId: string | undefined
    let newDebtName: string | undefined
    const person = read.people.length === 1 ? read.people[0] : undefined
    if (person) {
      const match = matchByName(debts, phraseKeys(words, person))
      if (match.length === 1) debtId = match[0].id
      else {
        newDebtName = phraseText(person)
        flag('debt', newDebtName)
      }
      for (let at = person.start; at <= person.end; at++) words[at].use = 'cue'
      const before = plainAt(person.start - 1)
      if (before === 'to' || before === 'from' || before === 'by')
        words[person.start - 1].use = 'cue'
    } else {
      flag('debt', read.people.map(phraseText).join(', '))
    }
    if (!read.action) flag('claimAction', words[claim.at].text)

    const taken = mentions.filter(
      (item) =>
        isFree(item.start) &&
        (!item.preposition || read.accountPrepositions.has(item.preposition)),
    )
    let account = settleAccount(
      'account',
      taken.filter((item) => item.preposition || standsAlone(item)),
    )
    // Debts are kept in kwacha, so they cannot move a dollar account.
    if (account && account.currency !== 'MWK') {
      flag('account', account.name)
      account = undefined
    }
    const draft: ClaimDraft = {
      ...settleBasics(undefined, 'MWK'),
      type: 'claim',
      debtId,
      newDebtName,
      claimAction: read.action,
      accountId: account?.id,
      note: typedText(leftover()) || undefined,
    }
    return { ok: true, draft, typed }
  }

  // 6. Income.
  const readIncome = (): TextEntryResult => {
    words.forEach((word, at) => {
      const key = plainAt(at)
      if (key === 'received' || key === 'receive' || key === 'earned')
        word.use = 'cue'
    })
    if (gotPaid >= 0) {
      words[gotPaid].use = 'cue'
      words[gotPaid + 1].use = 'cue'
    }
    const account = pickAccount(namedWith(DEPOSIT_PREPOSITIONS))
    const basics = settleBasics(account)
    const payer = leftover()
    const matched = matchSource(sources, payer)
    // Money from someone with a debt may be them paying it back.
    if (
      matched.length === 0 &&
      payer.length > 0 &&
      matchByName(debts, keysOf(payer)).length > 0
    )
      return { ok: false, reason: 'unclear-type' }
    if (sources.length > 0 && matched.length !== 1) flag('incomeSource')
    const draft: IncomeDraft = {
      ...basics,
      type: 'income',
      payee: typedText(payer) || undefined,
      accountId: account?.id,
      sourceId: matched.length === 1 ? matched[0].id : undefined,
    }
    return { ok: true, draft, typed }
  }
  /** The named account, or the only one that could hold this currency. */
  const pickAccount = (named: readonly Mention[]) => {
    if (named.length > 0) return settleAccount('account', named)
    const currency = amounts.length === 1 ? amounts[0].currency : undefined
    const possible = accounts.filter(
      (account) => !currency || account.currency === currency,
    )
    if (possible.length === 1) return possible[0]
    flag('account')
    return undefined
  }
  if (isIncome) return readIncome()

  // 7. Expenses, the default.
  const findTargets = (items: readonly Word[]) => {
    const phrases = [items, trimSpending(items)].map((phrase) =>
      normalizeAlias(typedText(phrase)),
    )
    const matches = (name: string) => phrases.includes(normalizeAlias(name))
    const byAlias = aliases.filter((item) => matches(item.alias))
    return byAlias.length > 0
      ? byAlias
      : templates.filter((item) => matches(item.payee))
  }
  let named = namedWith(EXPENSE_PREPOSITIONS)
  // "Airtel 2k" with a saved "airtel" shortcut names the payee, and "Fuel 5k"
  // is not paid from a "Fuel card". Such words are accounts only after "from".
  const isPayeeToo = (mention: Mention) =>
    !mention.preposition &&
    (findTargets(words.slice(mention.start, mention.end + 1)).length > 0 ||
      matchCategory(
        categories,
        phraseKeys(words, mention).filter((key) => !GLUE.has(key)),
      ).length > 0)
  const inAccount = (at: number) =>
    named.some((item) => at >= item.start && at <= item.end)
  const hasPayee = words.some(
    (word, at) =>
      word.use === 'free' &&
      !inAccount(at) &&
      !GLUE.has(word.key) &&
      !SPENDING_WORDS.has(word.key),
  )
  if (!hasPayee || named.length > 1)
    named = named.filter((mention) => !isPayeeToo(mention))
  named.forEach(take)

  const spent = words.some((_, at) => SPENDING_WORDS.has(plainAt(at) ?? ''))
  let targets = findTargets(leftover())
  strayCurrency = takeStrayCurrency(words)
  const payee = trimSpending(leftover())
  const payeeKeys = keysOf(payee)
  if (targets.length === 0) targets = findTargets(payee)
  const byName = matchCategory(categories, payeeKeys)
  if (!spent && payee.length > 0) {
    const source = sources.filter((item) =>
      containsKeys(payeeKeys, nameKeys(item.name)),
    )
    if (source.length > 0) {
      const exact = source.some((item) =>
        sameKeys(nameKeys(item.name), payeeKeys),
      )
      if (!exact || targets.length > 0 || byName.length > 0)
        return { ok: false, reason: 'unclear-type' }
      return readNamedIncome(source)
    }
  }
  // "John 30k" or "paid John 30k" may settle a debt.
  if (
    targets.length === 0 &&
    byName.length === 0 &&
    matchByName(debts, payeeKeys).length > 0
  )
    return { ok: false, reason: 'unclear-type' }

  const typedCurrency = amounts.length === 1 ? amounts[0].currency : undefined
  const currencyOf = (id: string) =>
    accounts.find((account) => account.id === id)?.currency
  let account: Account | undefined
  if (named.length > 0) {
    account = settleAccount('account', named)
  } else {
    const ids = unique(
      targets
        .filter(
          (item) =>
            !typedCurrency || currencyOf(item.accountId) === typedCurrency,
        )
        .map((item) => item.accountId),
    )
    account =
      ids.length === 1
        ? accounts.find((item) => item.id === ids[0])
        : ids.length > 1
          ? settleAccount('account', [])
          : pickAccount([])
  }
  const basics = settleBasics(account)

  // Prefer the saved expense for this account over the same payee elsewhere.
  const here = targets.filter((item) => item.accountId === account?.id)
  const matches = here.length > 0 ? here : targets
  const payees = unique(matches.map((item) => normalizeAlias(item.payee)))
  const payeeName =
    payees.length === 1 ? matches[0].payee : typedText(payee) || undefined
  const rules = context.rules ?? []
  const corrected = unique(
    matches.map(
      (item) =>
        correctedTarget(
          { ...item, accountId: account?.id ?? item.accountId },
          rules,
        ).categoryId,
    ),
  )
  let categoryId = corrected.length === 1 ? corrected[0] : undefined
  if (targets.length === 0 && payee.length > 0) {
    const preferred =
      account &&
      correctedTarget(
        {
          payee: typedText(payee),
          categoryId: '',
          accountId: account.id,
        },
        rules,
      ).categoryId
    categoryId = preferred || (byName.length === 1 ? byName[0].key : undefined)
  }
  if (!categoryId) flag('category')

  const understood =
    amounts.length > 0 ||
    date !== null ||
    named.length > 0 ||
    targets.length > 0 ||
    categoryId !== undefined
  if (!understood) return { ok: false, reason: 'not-understood' }

  const draft: ExpenseDraft = {
    ...basics,
    type: 'expense',
    payee: payeeName,
    categoryId,
    // Only a saved expense used as it was counts as a suggestion, the same as
    // choosing its chip and leaving the account alone.
    suggestedCategoryId:
      here.length > 0 && payees.length === 1 ? categoryId : undefined,
    accountId: account?.id,
  }
  return { ok: true, draft, typed }

  function readNamedIncome(source: typeof sources): TextEntryResult {
    const into =
      named.length > 0 ? settleAccount('account', named) : pickAccount([])
    const income: IncomeDraft = {
      ...settleBasics(into),
      type: 'income',
      payee: source.length === 1 ? source[0].name : typedText(payee),
      accountId: into?.id,
      sourceId: source.length === 1 ? source[0].id : undefined,
    }
    if (source.length > 1) flag('incomeSource')
    return { ok: true, draft: income, typed }
  }
}

const isEdgeWord = (word: Word) => !word.named && GLUE.has(word.key)

const keysOf = (items: readonly Word[]) => items.map((word) => word.key)

const phraseKeys = (words: readonly Word[], { start, end }: Phrase) =>
  keysOf(words.slice(start, end + 1))

/** "paid for lunch" is about lunch. */
function trimSpending(items: readonly Word[]) {
  let start = 0
  while (
    start < items.length &&
    !items[start].named &&
    (SPENDING_WORDS.has(items[start].key) || GLUE.has(items[start].key))
  )
    start++
  return items.slice(start)
}

function containsKeys(keys: readonly string[], name: readonly string[]) {
  return (
    name.length > 0 &&
    keys.some((_, at) => sameKeys(keys.slice(at, at + name.length), name))
  )
}

/**
 * Locks saved names that hold digits or several words, longest first, so
 * "Bus 32" is not K32 and "Friday Market" is not a date.
 */
function protectNames(words: Word[], names: readonly string[]) {
  const phrases = new Map<string, string[]>()
  for (const name of names) {
    const keys = nameKeys(name)
    const isNumber = keys.every((key) => readNumber(key) || GLUE.has(key))
    if (isNumber || (keys.length < 2 && !/\p{N}/u.test(name))) continue
    phrases.set(keys.join(' '), keys)
  }
  const longestFirst = [...phrases.values()].sort(
    (left, right) => right.length - left.length,
  )
  for (const keys of longestFirst) {
    for (let at = 0; at + keys.length <= words.length; at++) {
      const span = words.slice(at, at + keys.length)
      if (span.some((word) => word.named) || !sameKeys(keysOf(span), keys))
        continue
      for (const word of span) word.named = true
    }
  }
}

/** Finds every place that names an active account. */
function findAccounts(
  words: readonly Word[],
  accounts: readonly Account[],
  keyAt: (at: number) => string | undefined,
) {
  const names = accounts.map((account) => ({
    account,
    keys: nameKeys(account.name),
  }))
  const mentions: Mention[] = []
  for (let at = 0; at < words.length; at++) {
    const key = keyAt(at)
    if (key === undefined) continue
    let end = at
    let matches = names
      .filter(({ keys }) =>
        keys.every((item, offset) => keyAt(at + offset) === item),
      )
      .sort((left, right) => right.keys.length - left.keys.length)
    if (matches.length > 0) {
      // The whole name. The longest wins: "NBS Savings" over "NBS".
      const { length } = matches[0].keys
      matches = matches.filter(({ keys }) => keys.length === length)
      end = at + length - 1
    } else {
      // A saved payee such as "Airtel airtime" is not the account.
      if (words[at].named || GENERIC_ACCOUNT_WORDS.has(key) || GLUE.has(key))
        continue
      matches = names.filter(({ keys }) => keys.includes(key))
      if (matches.length === 0) continue
      for (;;) {
        const next = keyAt(end + 1)
        if (next === undefined || words[end + 1].named) break
        const closer = matches.filter(({ keys }) => keys.includes(next))
        if (closer.length === 0) break
        matches = closer
        end++
      }
    }
    // "NBS bank" and "Airtel wallet" say no more than "NBS" and "Airtel".
    const after = keyAt(end + 1)
    if (
      after !== undefined &&
      !words[end + 1].named &&
      GENERIC_ACCOUNT_WORDS.has(after)
    )
      end++
    let before = at - 1
    while (['my', 'the'].includes(keyAt(before) ?? '')) before--
    const preposition = keyAt(before)
    mentions.push({
      start: at,
      end,
      accounts: matches.map((item) => item.account),
      preposition:
        preposition !== undefined &&
        GLUE.has(preposition) &&
        !SEPARATORS.has(preposition)
          ? preposition
          : undefined,
    })
    at = end
  }
  return mentions
}

/** Two amounts, each with its own words or with "and" or a comma between. */
function looksLikeSeveral(
  words: readonly Word[],
  amounts: readonly ReadAmount[],
  mentions: readonly Mention[],
) {
  if (amounts.length < 2) return false
  const first = amounts[0]
  const last = amounts[amounts.length - 1]
  if (
    words
      .slice(first.end + 1, last.start)
      .some((word) => word.use === 'free' && SEPARATORS.has(word.key))
  )
    return true
  const isAccount = (at: number) =>
    mentions.some((item) => at >= item.start && at <= item.end)
  let described = 0
  let start = 0
  for (const end of [...amounts.map((item) => item.start), words.length]) {
    const hasWords = words
      .slice(start, end)
      .some(
        (word, offset) =>
          word.use === 'free' &&
          !GLUE.has(word.key) &&
          !isAccount(start + offset),
      )
    if (hasWords) described++
    start = end
  }
  return described > 1
}

/** A category only when every word belongs to its name. */
function matchCategory<T extends { name: string }>(
  categories: readonly T[],
  typed: readonly string[],
) {
  const keys = typed.filter((key) => !GLUE.has(key))
  if (keys.length === 0) return []
  const names = categories.map((category) => ({
    category,
    keys: nameKeys(category.name).filter((key) => !GLUE.has(key)),
  }))
  const exact = names.filter((item) => sameKeys(item.keys, keys))
  const matches =
    exact.length > 0
      ? exact
      : names.filter(
          (item) =>
            keys.every((key) => item.keys.includes(key)) &&
            keys.some((key) => key !== 'out'),
        )
  return matches.map((item) => item.category)
}

/** The full name if there is one, otherwise every name holding these words. */
function matchByName<T extends { name: string }>(
  items: readonly T[],
  keys: readonly string[],
) {
  if (keys.length === 0) return []
  const exact = items.filter((item) => sameKeys(nameKeys(item.name), keys))
  if (exact.length > 0) return exact
  return items.filter((item) => {
    const name = nameKeys(item.name)
    return keys.every((key) => name.includes(key) && !GLUE.has(key))
  })
}

/** A source named in full, otherwise any that shares a telling word. */
function matchSource<T extends { name: string }>(
  sources: readonly T[],
  payer: readonly Word[],
) {
  const keys = keysOf(payer)
  const full = sources.filter((item) => containsKeys(keys, nameKeys(item.name)))
  if (full.length > 0) return full
  return sources.filter((item) =>
    nameKeys(item.name).some((key) => !GLUE.has(key) && keys.includes(key)),
  )
}

type ClaimCue = { kind: ClaimVerb; at: number; backAt?: number }

/** "lent", "borrowed", "repaid" and "paid … back". */
function findClaimVerbs(
  words: readonly Word[],
  plainAt: (at: number) => string | undefined,
) {
  const cues: ClaimCue[] = []
  words.forEach((_, at) => {
    const key = plainAt(at) ?? ''
    const kind = CLAIM_WORDS.get(key)
    if (kind) cues.push({ kind, at })
    if (key !== 'paid' && key !== 'pay') return
    for (let next = at + 1; next <= at + 5; next++) {
      const word = plainAt(next)
      if (word === 'back') cues.push({ kind: 'repay', at, backAt: next })
      if (word === 'back' || word === undefined || word === 'for') break
    }
  })
  return cues
}

/**
 * Works out who gave money to whom. Giving raises what they owe you and
 * receiving lowers it, so a direction that could be read both ways is left
 * out. "Borrowed John 30k", for one, often means the money was lent to John.
 */
function readClaim(
  words: readonly Word[],
  claim: ClaimCue,
  mentions: readonly Mention[],
  plainAt: (at: number) => string | undefined,
): {
  action?: Extract<ClaimAction, 'give' | 'receive'>
  people: Phrase[]
  pronouns: number[]
  accountPrepositions: ReadonlySet<string>
} {
  const isName = (at: number): boolean => {
    if (at < 0 || at >= words.length || words[at].use !== 'free') return false
    if (words[at].named) return true
    const { key } = words[at]
    if (key === 'and')
      return [at - 1, at + 1].every(
        (beside) => plainAt(beside) !== 'and' && isName(beside),
      )
    return !GLUE.has(key) && !PRONOUNS.has(key) && at !== claim.backAt
  }
  /** "John NBS" is a person and an account, unless it is a saved name. */
  const startsAccount = (at: number) =>
    !words[at].named && mentions.some((mention) => mention.start === at)
  const phraseFrom = (start: number): Phrase | undefined => {
    while (plainAt(start) === 'my') start++
    let end = start
    while (isName(end) && !(end > start && startsAccount(end))) end++
    return end > start ? { start, end: end - 1 } : undefined
  }
  const bare = (item: Phrase) =>
    mentions.some(
      (mention) =>
        !mention.preposition &&
        mention.start === item.start &&
        mention.end === item.end,
    )

  let subjectStart = claim.at
  while (isName(subjectStart - 1)) subjectStart--
  const subject =
    subjectStart < claim.at
      ? { start: subjectStart, end: claim.at - 1 }
      : undefined
  const beforeVerb = plainAt(claim.at - 1)
  const plainStart =
    beforeVerb === undefined ||
    ['i', 'we', "i've", "we've", ',', ';'].includes(beforeVerb)

  // "me" just after the verb, or after "to" or "from".
  const me = words.flatMap((_, at) =>
    ['me', 'us'].includes(plainAt(at) ?? '') ? [at] : [],
  )
  const fromMe = me.some((at) => plainAt(at - 1) === 'from')
  const toMe = me.some((at) => plainAt(at - 1) !== 'from')
  const pronouns = me.flatMap((at) =>
    ['to', 'from'].includes(plainAt(at - 1) ?? '') ? [at - 1, at] : [at],
  )

  // "paid back John" as well as "paid John back".
  const object =
    phraseFrom(claim.at + 1) ??
    (claim.backAt === undefined ? undefined : phraseFrom(claim.backAt + 1))
  const afterPreposition = words.flatMap((_, at) => {
    const key = plainAt(at) ?? ''
    const phrase = ['to', 'from', 'by'].includes(key) && phraseFrom(at + 1)
    return phrase ? [[key, phrase] as const] : []
  })
  const byPrep = new Map(afterPreposition)
  const extra = byPrep.size < afterPreposition.length
  const by = byPrep.get('by')
  const person = subject ?? by
  const isAccount = (item: Phrase | undefined) =>
    item !== undefined &&
    mentions.some(
      (mention) => mention.start === item.start && mention.end >= item.end,
    )

  // An account can stand where a person would. "From NBS" is where money you
  // lent came from, but it is who you borrowed from.
  const youGave = !person && claim.kind !== 'borrow'
  const theyBorrowed = Boolean(person) && claim.kind === 'borrow'
  const accountPrepositions = new Set([
    ...NEUTRAL_PREPOSITIONS,
    ...(youGave || theyBorrowed ? ['from'] : ['to', 'into', 'in']),
  ])
  const personAfter = (key: string) => {
    const phrase = byPrep.get(key)
    return phrase && !(isAccount(phrase) && accountPrepositions.has(key))
      ? phrase
      : undefined
  }
  const to = personAfter('to')
  const from = personAfter('from')

  const placed = [subject, by, object, to, from].filter(
    (item): item is Phrase => item !== undefined,
  )
  // "lent 30k John": probably John, but the order does not say who gave.
  const loose: Phrase[] = []
  if (placed.length === 0) {
    for (let at = 0; at < words.length; at++) {
      if (words[at - 1]?.use !== 'amount') continue
      const phrase = phraseFrom(at)
      if (phrase && !bare(phrase)) loose.push(phrase)
    }
  }
  const people = placed.length > 0 ? placed : loose
  const result = { people, pronouns, accountPrepositions }
  if (people.length > 1 || loose.length > 0 || extra) return result
  if (!person && !plainStart) return result

  switch (claim.kind) {
    case 'lend':
      if (person) return toMe || by ? { ...result, action: 'receive' } : result
      if (from || fromMe) return result
      if (toMe) return object || to ? result : { ...result, action: 'receive' }
      return { ...result, action: 'give' }
    case 'borrow':
      if (toMe) return result
      if (person) return { ...result, action: 'give' }
      if (object || to || fromMe) return result
      return { ...result, action: 'receive' }
    case 'repay':
      if (fromMe) return result
      if (person) return { ...result, action: 'receive' }
      return (object || to) && !toMe ? { ...result, action: 'give' } : result
    case 'repayment':
      if (toMe || fromMe || person) return result
      if (from) return { ...result, action: 'receive' }
      return to ? { ...result, action: 'give' } : result
  }
}

const PRONOUNS = new Set([
  ...[
    'i',
    'we',
    "i've",
    "we've",
    'me',
    'us',
    'was',
    'were',
    'been',
    'have',
    'has',
    'had',
  ],
  ...['him', 'her', 'them', 'he', 'she', 'they', 'it'],
])
