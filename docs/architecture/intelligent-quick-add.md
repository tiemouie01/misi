# Intelligent Quick Add architecture

Phase 1 helps a signed-in user fill a **new expense**. The server prepares
history and enforces ownership. The browser ranks candidates as the user types.
The user reviews the draft and explicitly saves it.

[User guide](../guides/intelligent-quick-add.md) · [Storage and switches](../reference/quick-add-preferences.md) · [Decision record](../decisions/0001-local-first-predictions.md)

## Data flow

```mermaid
flowchart TD
    H[Saved expenses] --> B[Authenticated bootstrap]
    P[Shortcuts and preferences] --> B
    B --> R[Recents and templates]
    R --> L[Local ranking]
    K[Keypad, currency and entry time] --> L
    L --> C[Up to three suggestions]
    B --> S[Shortcut picker]
    C --> D[Editable expense]
    S --> D
    D -->|Explicit save| M[Authenticated addTransaction]
    M --> H
    M -->|Matching suggestion| T[Track category corrections]
    T -->|Three consistent changes| Q[Offer preference]
    Q -->|Accept| P
    Q -->|Decline| X[Discard proposal]
```

### 1. Build two views of the same history

[`loadBootstrapData`](../../convex/misi.ts) queries `transactions` using
`by_user_and_type_and_time` with the authenticated user, expense type and
a rolling 90-day lower bound. It filters out inactive accounts and archived
or system categories. [Grouping](../../shared/one-tap-recents.ts) also skips
adjustments, auto-saves, blank payees, missing references and nonpositive or
nonfinite amounts.

| Bootstrap field    | Grouping                                      | Amount and order                                                                                                                         |
| ------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `oneTapRecents`    | Normalized payee and category across accounts | Order by frequency, then recency. Take three. Use the most frequent stored MWK amount, breaking ties by recency, and its latest account. |
| `expenseTemplates` | Normalized payee, category and account        | Keep all eligible groups, occurrence times and per-amount counts and latest times. Order groups and amounts by frequency, then recency.  |
| `categoryUsage`    | Category key from the broader expense query   | Orders category pills separately from the three suggestions.                                                                             |

Normalizing a payee trims and collapses whitespace and lowercases it. The
latest spelling supplies the display name. Template amounts use the account’s
native currency. [FX helpers](../../shared/fx.ts) convert historical USD
expenses using their recorded rate. Rows with unusable conversions cannot
contribute to USD template matching. The legacy recents path displays its
stored MWK value using the current rate for a USD account when possible.

### 2. Rank on the device

[`QuickAddSheet`](../../src/components/app/quick-add.tsx) receives the
bootstrap fields from the [provider](../../src/components/app/quick-add-provider.tsx)
or the reconciliation and debt screens. It skips prediction for edits,
auto-saves and other transaction types.

[Contextual ranking](../../shared/quick-add-context.ts) uses the draft’s
`occurredAt`. It considers occurrences at or before that time. Until at least
one template spans three distinct Blantyre dates, it returns `null`. With an
empty keypad this leaves the original recents in place. With digits entered,
ordinary templates remain available.

For each template with history, let `n` be its occurrence count. Each
occurrence earns four points within one clock hour of the entry hour, including
across midnight, two for matching weekday and one for matching payday-cycle
third. The score is `log2(1 + n) + totalPoints / max(3, n)`. The denominator
limits the influence of a single coincidental match.

- A template logged less than three hours ago sorts behind all others. Within
  each group, higher scores come first. Stable ties inherit the original order.
- The calendar uses Blantyre time (UTC+2). [Cycle math](../../shared/cycle-period.ts)
  uses the current payday setting for both past and current dates. It does not
  reconstruct historical payday changes.
- With an empty keypad, a contextual chip supplies the most common native
  amount. With digits, [the calculator](../../shared/calculator.ts) supplies
  the value to match. Filter to active accounts of the selected currency.
  Exact matches outrank other templates, even during the cooldown. Among exact
  matches, compare usage of that amount and then its most recent occurrence.
- Applying a typed template preserves the expression. Choosing an empty-keypad
  recent can set the digits. The [shortcut picker](../../src/components/app/expense-shortcuts.tsx)
  applies only the target fields and disables cross-currency choices while
  digits are present.

The sheet applies accepted category preferences and removes duplicate targets
by normalized payee, category and account. Collisions can leave fewer than three
chips. Shortcuts use the same category override.

### 3. Save and learn

[`useQuickAddSheet`](../../src/lib/use-quick-add-sheet.ts) closes a new entry
optimistically and calls `api.misi.addTransaction`. The client includes
`suggestedCategoryId` only if the selected suggestion still matches the payee
and account. Switching modes clears the selection. Server-side transaction
validation, FX capture and balance updates still use the ordinary posting path.

[`recordExpenseCorrection`](../../convex/model/transactions.ts) runs in the
same Convex mutation as the insert and balance update. A failed write rolls
back both. Manual entries without a suggestion and edits to existing transactions
do not advance the counter. [Preference decisions](../reference/quick-add-preferences.md)
affect future suggestions only.

## Operational limits

The three-chip limit applies to display. Bootstrap size still grows with
distinct templates, timestamps, amount buckets and saved links. Measure payload
size and sheet latency with representative histories before expanding the window.
The in-session submit guard cannot deduplicate independent requests across
sessions. See the [test guide](../testing/intelligent-quick-add.md) for failure
and replay checks.
