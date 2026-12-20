import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { AtSign, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { correctedTarget } from '../../../shared/expense-rules'
import { api } from '../../../convex/_generated/api'
import {
  MAX_ALIAS_LENGTH,
  expenseTargetKey,
  matchingAliases,
  normalizeAlias,
} from '../../../shared/expense-aliases'

import type { Doc } from '../../../convex/_generated/dataModel'
import type { ExpenseTarget } from '../../../shared/expense-aliases'
import type { Category } from '#/lib/categories'
import type { Account } from '#/lib/app-data'

type Alias = Doc<'expenseAliases'>
type Props = {
  rules: Doc<'expenseRules'>[]
  aliases: Alias[]
  templates: ExpenseTarget[]
  accounts: Account[]
  categories: Category[]
  currency?: Account['currency']
  onApply: (target: ExpenseTarget) => void
}

export function ExpenseShortcuts(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="chip">
          <AtSign />
          Shortcuts
        </Button>
      </DialogTrigger>
      {open && (
        <ShortcutPicker
          {...props}
          onApply={(item) => {
            props.onApply(item)
            setOpen(false)
          }}
        />
      )}
    </Dialog>
  )
}

function ShortcutPicker({
  aliases,
  rules,
  templates,
  accounts,
  categories,
  currency,
  onApply,
}: Props) {
  const save = useMutation(api.misi.saveExpenseAlias)
  const remove = useMutation(api.misi.deleteExpenseAlias)
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState<{
    item?: Alias
    name: string
    key: string
  } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const activeAccounts = new Map(
    accounts.filter((a) => !a.archived).map((a) => [a.id, a]),
  )
  const activeCategories = new Map(
    categories.filter((c) => !c.archived && !c.isSystem).map((c) => [c.key, c]),
  )
  function describe(target: ExpenseTarget) {
    const account = activeAccounts.get(target.accountId)
    const category = activeCategories.get(target.categoryId)
    if (!account || !category) return null
    return {
      account,
      category,
      label: [target.payee, category.name, account.name].join(' · '),
    }
  }
  const choices = new Map<string, ExpenseTarget>()
  for (const target of [...templates, ...aliases]) {
    if (describe(target)) choices.set(expenseTargetKey(target), target)
  }
  const matches = matchingAliases(aliases, query)
  const available = matches.filter((item) => describe(item))
  const unavailable = matches.filter((item) => !describe(item))
  const conflict =
    available.filter((item) => item.alias === normalizeAlias(query)).length > 1

  function edit(item?: Alias) {
    setError('')
    setConfirmDelete(false)
    setEditor({
      item,
      name: item?.alias ?? query,
      key: item && describe(item) ? expenseTargetKey(item) : '',
    })
  }

  async function submit() {
    if (!editor || busy) return
    setBusy(true)
    setError('')
    try {
      if (confirmDelete && editor.item) {
        await remove({ id: editor.item._id })
        setQuery('')
      } else {
        const target = choices.get(editor.key)
        const account = accounts.find((a) => a.id === target?.accountId)
        if (!target || !account) return
        await save({
          id: editor.item?._id,
          alias: editor.name,
          accountId: account.id as Alias['accountId'],
          categoryId: target.categoryId,
          payee: target.payee,
        })
        setQuery(normalizeAlias(editor.name))
      }
      setEditor(null)
    } catch (e) {
      setError(
        e instanceof ConvexError && typeof e.data === 'string'
          ? e.data
          : 'Could not update shortcuts. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent sheet>
      <DialogHeader>
        <DialogTitle>
          {editor
            ? editor.item
              ? 'Edit shortcut'
              : 'New shortcut'
            : 'Expense shortcuts'}
        </DialogTitle>
        <DialogDescription>
          {editor
            ? 'Link a short name to a payee, category and account.'
            : 'Choose a saved expense. Your amount stays as entered.'}
        </DialogDescription>
      </DialogHeader>
      {editor ? (
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="shortcut-name">Shortcut</Label>
            <Input
              id="shortcut-name"
              maxLength={MAX_ALIAS_LENGTH}
              value={editor.name}
              disabled={busy || confirmDelete}
              placeholder="e.g. ride"
              onChange={(event) =>
                setEditor({ ...editor, name: event.target.value })
              }
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="shortcut-template">Expense template</Label>
            <Select
              value={editor.key}
              disabled={busy || confirmDelete}
              onValueChange={(key) => setEditor({ ...editor, key })}
            >
              <SelectTrigger id="shortcut-template" className="w-full min-w-0">
                <SelectValue placeholder="Choose an expense" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                className="w-(--radix-select-trigger-width)"
              >
                {[...choices].map(([key, target]) => (
                  <SelectItem key={key} value={key}>
                    {describe(target)?.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {error && (
            <p role="alert" className="text-sm text-coral-deep">
              {error}
            </p>
          )}
          {confirmDelete && (
            <p className="text-sm">
              Remove this shortcut? Past transactions will stay unchanged.
            </p>
          )}
          <div className="flex items-center gap-2">
            {editor.item && !confirmDelete && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Delete shortcut"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 />
              </Button>
            )}
            <Button
              className="ml-auto"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                confirmDelete ? setConfirmDelete(false) : setEditor(null)
              }
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={confirmDelete ? 'destructive' : 'default'}
              disabled={
                busy ||
                (!confirmDelete &&
                  (!normalizeAlias(editor.name) || !choices.has(editor.key)))
              }
            >
              {busy ? 'Working…' : confirmDelete ? 'Remove' : 'Save shortcut'}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Input
            aria-label="Find a shortcut"
            placeholder="Find a shortcut"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={MAX_ALIAS_LENGTH}
          />
          <div className="grid min-w-0 gap-2">
            {conflict && (
              <p role="status" className="text-sm font-semibold">
                Which expense did you mean?
              </p>
            )}
            {!matches.length && (
              <p className="text-sm text-sea-ink-soft">
                {!choices.size
                  ? 'Log an expense with a payee to create your first shortcut.'
                  : aliases.length
                    ? 'No matching shortcuts.'
                    : 'Create a shortcut from a recent expense.'}
              </p>
            )}
            {available.map((item) => {
              const target = correctedTarget(item, rules)
              const info = describe(target)
              if (!info) return null
              const { account, category } = info
              const Icon = category.icon
              const incompatible = currency && currency !== account.currency
              return (
                <div
                  key={item._id}
                  className="glass-well flex min-w-0 items-center gap-1 rounded-2xl pr-2"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={Boolean(incompatible)}
                    className="h-auto min-w-0 flex-1 justify-start gap-3 rounded-2xl px-3 py-3 text-left text-sea-ink"
                    onClick={() => onApply(target)}
                  >
                    <Icon
                      className="size-5"
                      style={{ color: category.color }}
                    />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate">
                        {item.alias} → {item.payee}
                      </span>
                      <span className="truncate text-xs font-normal text-sea-ink-soft">
                        {category.name} · {account.name} · {account.currency}
                      </span>
                      {incompatible && (
                        <span className="text-xs">
                          Clear amount to switch currency
                        </span>
                      )}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={'Edit ' + info.label}
                    onClick={() => edit(item)}
                  >
                    <Pencil />
                  </Button>
                </div>
              )
            })}
            {unavailable.map((item) => (
              <Button
                type="button"
                variant="outline"
                key={item._id}
                onClick={() => edit(item)}
              >
                <span className="truncate">{item.alias} · Unavailable</span>
                <Pencil />
              </Button>
            ))}
          </div>
          {choices.size > 0 && (
            <Button type="button" onClick={() => edit()}>
              <Plus />
              New shortcut
            </Button>
          )}
        </>
      )}
    </DialogContent>
  )
}
