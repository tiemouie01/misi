import { convexQuery } from '@convex-dev/react-query'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import { ArrowDownLeft, ArrowUpRight, Plus, Search, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { api } from '../../../convex/_generated/api'
import { CurrencyToggle } from '#/components/app/currency-toggle'
import { AppProviders } from '#/components/app/app-providers'
import { Bead } from '#/components/debts/glass-list'
import { DebtRow } from '#/components/debts/list/debt-row'
import { DebtsSummary } from '#/components/debts/list/debts-summary'
import { Button } from '#/components/ui/button'
import { Card } from '#/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { mapDebt } from '#/lib/debts'
import { formatAmountInput, parseAmount } from '#/lib/onboarding-data'
import { errorMessage } from '#/lib/error-message'

import type { Id } from '../../../convex/_generated/dataModel'
import type { Debt } from '#/lib/app-data'

type OpeningSide = 'you_owe' | 'owed_to_you'

const bootstrapQuery = convexQuery(api.misi.bootstrap, {})
const listDebtsQuery = convexQuery(api.misi.listDebts, {})

export const Route = createFileRoute('/app/debts/')({
  loader: async ({ context }) => {
    const [data] = await Promise.all([
      context.queryClient.ensureQueryData(bootstrapQuery),
      context.queryClient.ensureQueryData(listDebtsQuery),
    ])
    if (data === null || !data.settings?.onboardedAt) {
      throw redirect({ to: '/onboarding' })
    }
  },
  component: DebtsPage,
})

function DebtsPage() {
  const queryClient = useQueryClient()
  const { data: rows } = useSuspenseQuery(listDebtsQuery)
  const createDebt = useMutation(api.misi.createDebt)
  const restoreDebt = useMutation(api.misi.restoreDebt)
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [openingSide, setOpeningSide] = useState<OpeningSide>('you_owe')
  const [opening, setOpening] = useState('')

  const debts = rows.map(mapDebt)
  const archivedCount = debts.filter((debt) => debt.archived).length
  const visible = useMemo(() => {
    const filtered = debts.filter((debt) =>
      showArchived ? debt.archived : !debt.archived,
    )
    const needle = query.trim().toLowerCase()
    if (!needle) return filtered
    return filtered.filter((debt) => debt.name.toLowerCase().includes(needle))
  }, [debts, query, showArchived])

  const parsedOpening = parseAmount(opening)

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: bootstrapQuery.queryKey }),
      queryClient.invalidateQueries({ queryKey: listDebtsQuery.queryKey }),
    ])
  }

  async function save() {
    if (saving) return
    setError(null)
    setSaving(true)
    try {
      const signedOpening =
        parsedOpening === 0
          ? 0
          : openingSide === 'you_owe'
            ? -parsedOpening
            : parsedOpening
      await createDebt({
        name,
        openingBalance: signedOpening,
      })
      await invalidate()
      setEditorOpen(false)
      setName('')
      setOpening('')
      setOpeningSide('you_owe')
      toast.success('Debt added')
    } catch (caught) {
      setError(errorMessage(caught, 'Unable to add debt'))
    } finally {
      setSaving(false)
    }
  }

  async function restore(debt: Debt) {
    try {
      await restoreDebt({ debtId: debt.id as Id<'debts'> })
      await invalidate()
      toast.success('Debt restored')
    } catch (caught) {
      toast.error(errorMessage(caught, 'Unable to restore debt'))
    }
  }

  return (
    <AppProviders>
      <main className="page-wrap py-6 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-sea-ink sm:text-4xl">
            Debts
          </h1>
          <div className="flex items-center gap-2.5">
            <CurrencyToggle />
            <Button
              type="button"
              onClick={() => {
                setError(null)
                setEditorOpen(true)
              }}
            >
              <Plus className="size-4" />
              Add debt
            </Button>
          </div>
        </header>

        <div className="mt-5 sm:mt-6">
          <DebtsSummary debts={debts} />
        </div>

        <Card variant="panel" className="mt-4 gap-0 p-4 sm:mt-6 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <h2 className="text-lg font-bold text-sea-ink">Your debts</h2>
            <ToggleGroup
              type="single"
              value={showArchived ? 'archived' : 'open'}
              onValueChange={(value) => {
                if (value) setShowArchived(value === 'archived')
              }}
              aria-label="Which debts to show"
            >
              <ToggleGroupItem value="open">
                Open · {debts.length - archivedCount}
              </ToggleGroupItem>
              <ToggleGroupItem value="archived">
                Archived · {archivedCount}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sea-ink-soft" />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
              className="h-11 rounded-full pl-10"
              aria-label="Search debts"
            />
          </div>

          {visible.length === 0 ? (
            <div
              className="flex flex-col items-center gap-2 px-3 py-10 text-center"
              role="status"
            >
              <Bead color="var(--lagoon)" className="size-12">
                {query.trim() ? (
                  <Search className="size-5" />
                ) : (
                  <Users className="size-5" />
                )}
              </Bead>
              <p className="font-semibold">
                {query.trim()
                  ? 'No matching debts'
                  : showArchived
                    ? 'No archived debts'
                    : 'No open debts'}
              </p>
              <p className="text-sm text-sea-ink-soft">
                {query.trim()
                  ? 'Try a different name.'
                  : showArchived
                    ? 'Debts you archive will appear here.'
                    : 'Use Add debt to track a person or loan.'}
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {visible.map((debt) => (
                <DebtRow
                  key={debt.id}
                  debt={debt}
                  onRestore={(target) => void restore(target)}
                />
              ))}
            </ul>
          )}
        </Card>
      </main>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent sheet>
          <DialogHeader>
            <DialogTitle>Add a person or loan</DialogTitle>
            <DialogDescription>
              Track one running balance per person, or name formal loans
              separately (e.g. Dad — Car loan).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="debt-name">Name</Label>
              <Input
                id="debt-name"
                className="mt-2"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Chisomo or Car loan"
              />
            </div>
            <div>
              <Label htmlFor="debt-opening">Starting balance (optional)</Label>
              <Input
                id="debt-opening"
                className="mt-2 h-14 text-xl font-bold tabular-nums md:text-xl"
                inputMode="decimal"
                value={opening}
                onChange={(event) =>
                  setOpening(formatAmountInput(event.target.value))
                }
                placeholder="0"
              />
              <p className="mt-1.5 text-xs text-sea-ink-soft">
                Leave at 0 to start fresh and log movements. This won’t change
                any account balance.
              </p>
            </div>
            {parsedOpening > 0 && (
              <fieldset>
                <legend className="field-label mb-2">
                  Who owes this starting balance?
                </legend>
                <ToggleGroup
                  type="single"
                  className="w-full"
                  value={openingSide}
                  aria-label="Who owes this starting balance?"
                  onValueChange={(value) => {
                    if (value === 'you_owe' || value === 'owed_to_you') {
                      setOpeningSide(value)
                    }
                  }}
                >
                  <ToggleGroupItem value="you_owe" className="h-11 flex-1 px-2">
                    <ArrowUpRight />
                    You owe
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="owed_to_you"
                    className="h-11 flex-1 px-2"
                  >
                    <ArrowDownLeft />
                    Owed to you
                  </ToggleGroupItem>
                </ToggleGroup>
              </fieldset>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-coral/8 px-4 py-3 text-sm font-semibold text-coral-deep"
              >
                {error}
              </p>
            )}
          </div>
          <DialogFooter sticky>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Add debt'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppProviders>
  )
}
