import { CornerDownLeft } from 'lucide-react'

import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { MAX_TEXT_ENTRY_LENGTH } from '../../../shared/text-entry'

import type { TextEntryFailure } from '../../../shared/text-entry'
import type { DraftField } from '../../../shared/transaction-draft'

export const TEXT_ENTRY_ID = 'quick-add-text'

export const textEntryFailures: Record<TextEntryFailure, string> = {
  empty: 'Type an entry first, like “Fuel 50k NBS yesterday”.',
  'too-long': 'That’s too long. Keep it to one short sentence.',
  several:
    'That looks like more than one transaction. Enter them one at a time.',
  'unclear-type':
    'Is that spending, income, a transfer or a debt? Try “spent”, “received”, “transfer” or “lent”, or use the form.',
  'not-understood':
    'Couldn’t read that. Try “Fuel 50k NBS yesterday”, or use the form.',
}

const FIELD_NAMES: Record<DraftField, string> = {
  amount: 'amount',
  currency: 'currency',
  date: 'date',
  payee: 'payee',
  category: 'category',
  account: 'account',
  toAccount: 'to account',
  incomeSource: 'income source',
  debt: 'person',
  claimAction: 'direction',
}

export function checkFieldName(field: DraftField) {
  const name = FIELD_NAMES[field]
  return `${name[0].toUpperCase()}${name.slice(1)}`
}

/** "Check category and account" */
export function checkSentence(fields: readonly DraftField[]) {
  const names = fields.map((field) => FIELD_NAMES[field])
  const last = names[names.length - 1]
  return `Check ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${last}`
}

/**
 * One line of text that fills the form below it. The sheet owns the result.
 * `ph-no-capture` keeps the typed words out of analytics and recordings.
 */
export function TextEntry({
  value,
  onChange,
  onFill,
  failure,
  summary,
  checks,
  hint,
  onCheck,
}: {
  value: string
  onChange: (value: string) => void
  onFill: () => void
  failure: string | null
  /** What the form now holds. Null until text has filled it. */
  summary: string | null
  checks: { field: DraftField; typed?: string }[]
  hint?: string
  onCheck: (field: DraftField) => void
}) {
  return (
    <div className="ph-no-capture mt-3 min-w-0 md:mt-5">
      <Label htmlFor={TEXT_ENTRY_ID} className="sr-only">
        Describe a transaction to fill in the form
      </Label>
      <div className="relative">
        <Input
          id={TEXT_ENTRY_ID}
          className="h-11 pr-12 pl-4 sm:h-10"
          placeholder="Try “Fuel 50k NBS yesterday”"
          aria-describedby="quick-add-text-result"
          autoComplete="off"
          enterKeyHint="go"
          // One over the limit, so a long paste is refused and not cut short.
          maxLength={MAX_TEXT_ENTRY_LENGTH + 1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {value.trim() && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Fill in the form"
            className="absolute inset-y-0 right-0.5 my-auto"
            onClick={onFill}
          >
            <CornerDownLeft />
          </Button>
        )}
      </div>
      <div id="quick-add-text-result" role="status">
        {failure ? (
          <p className="mt-2 px-1 text-sm font-semibold text-coral-deep">
            {failure}
          </p>
        ) : (
          summary !== null && (
            <p className="mt-2 truncate px-1 text-sm font-semibold text-sea-ink">
              <span className="sr-only">
                Filled in.{' '}
                {checks.length > 0
                  ? `${checkSentence(checks.map((check) => check.field))}.`
                  : 'Check it, then save.'}{' '}
              </span>
              {summary}
            </p>
          )
        )}
        {!failure && hint && (
          <p className="mt-1 px-1 text-sm text-sea-ink-soft">{hint}</p>
        )}
      </div>
      {checks.length > 0 && (
        <div
          role="group"
          aria-label="Needs checking"
          className="mt-2 flex min-w-0 flex-wrap gap-2"
        >
          {checks.map(({ field, typed }) => (
            <Button
              key={field}
              type="button"
              variant="chip"
              size="chip"
              data-text-check=""
              className="max-w-full border-coral/30! text-coral-deep"
              onClick={() => onCheck(field)}
            >
              <span className="shrink-0">{checkFieldName(field)}?</span>
              {typed && (
                <span className="truncate font-normal text-sea-ink-soft">
                  “{typed}”
                </span>
              )}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
