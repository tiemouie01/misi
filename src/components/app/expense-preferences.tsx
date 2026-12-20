import { useMutation } from 'convex/react'
import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { errorMessage } from '#/lib/error-message'
import { api } from '../../../convex/_generated/api'
import type { Doc } from '../../../convex/_generated/dataModel'
import type { Account } from '#/lib/app-data'
import type { Category } from '#/lib/categories'

export function ExpensePreferences({
  rules,
  accounts,
  categories,
}: {
  rules: Doc<'expenseRules'>[]
  accounts: Account[]
  categories: Category[]
}) {
  const decide = useMutation(api.misi.decideExpenseRule)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(false)
  const pending = rules.find((rule) => !rule.active)
  const active = rules.filter((rule) => rule.active)
  async function respond(
    id: Doc<'expenseRules'>['_id'],
    action: 'accept' | 'decline' | 'undo',
  ) {
    setBusy(true)
    setError('')
    try {
      await decide({ id, action })
    } catch (e) {
      setError(
        errorMessage(e, 'Unable to update this preference. Please try again.'),
      )
    } finally {
      setBusy(false)
    }
  }
  function name(key: string) {
    return categories.find((c) => c.key === key)?.name
  }
  function account(id: string) {
    return accounts.find((a) => a.id === id)?.name
  }
  return (
    <div className="mt-3 grid gap-2 text-sm">
      {pending && (
        <div className="glass-well grid gap-2 rounded-2xl p-3">
          <p className="font-bold wrap-anywhere">
            Suggest {name(pending.categoryId)} for {pending.payee}?
          </p>
          <p className="text-sea-ink-soft wrap-anywhere">
            You changed {name(pending.suggestedCategoryId)} to{' '}
            {name(pending.categoryId)} three times on{' '}
            {account(pending.accountId)}. This only affects future suggestions.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="chip"
              disabled={busy}
              onClick={() => void respond(pending._id, 'accept')}
            >
              Use category
            </Button>
            <Button
              type="button"
              size="chip"
              variant="outline"
              disabled={busy}
              onClick={() => void respond(pending._id, 'decline')}
            >
              No thanks
            </Button>
          </div>
        </div>
      )}
      {active.length > 0 && (
        <>
          <Button
            type="button"
            className="justify-self-start"
            size="chip"
            variant="link"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            Category preferences ({active.length})
          </Button>
          {expanded &&
            active.map((rule) => (
              <div
                key={rule._id}
                className="glass-well flex items-center justify-between gap-2 rounded-2xl p-3"
              >
                <div className="wrap-anywhere">
                  <p className="font-semibold">
                    {rule.payee} → {name(rule.categoryId)}
                  </p>
                  <p className="text-xs text-sea-ink-soft">
                    {account(rule.accountId)} · Future suggestions only
                  </p>
                </div>
                <Button
                  variant="outline"
                  type="button"
                  size="chip"
                  disabled={busy}
                  onClick={() => void respond(rule._id, 'undo')}
                >
                  <Undo2 />
                  Undo
                </Button>
              </div>
            ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
