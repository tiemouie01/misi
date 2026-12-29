# Quick Add preferences and configuration

[Schema](../../convex/schema.ts) · [Public Convex functions](../../convex/misi.ts) · [Ranking and save flow](../architecture/intelligent-quick-add.md)

## Stored records

Convex resolves the owner from the authenticated session. These tables are
additive. Existing transactions require no backfill. A category reference is
a category **key**. An account reference is an `accounts` document ID.

| Table            | Index and identity                                    | Stored values                                                                                                            |
| ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `expenseAliases` | `by_user_and_alias` on `userId, alias`                | Normalized `alias`, display `payee`, `categoryId`, `accountId` and owner. Each row points to one target.                 |
| `expenseRules`   | `by_user_and_target` on `userId, accountId, payeeKey` | Owner, account, normalized payee key, display `payee`, `suggestedCategoryId`, chosen `categoryId`, `count` and `active`. |
| `postedRequests` | `by_user_and_request` on `userId, requestId`          | Owner, request ID, a SHA-256 hash of the submitted fields and the `transactionId` it posted. One row per new entry.      |

A `postedRequests` row stays after its transaction is deleted so that a late
replay cannot post it again. Entries saved before this table existed, or without
a request ID, have no row.

The 90-day expense window does not expire these records. Bootstrap returns the
owner’s aliases, including unavailable links so users can edit or remove them.
It exposes rules at the three-correction threshold only when the account and
both categories are active and eligible. Archiving a reference hides a rule
without deleting it.

## Mutations

| Function under `api.misi` | Inputs and behavior                                                                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `saveExpenseAlias`        | Supply `alias`, `payee`, `categoryId`, `accountId` and optionally `id` to edit. Returns the saved ID. Validates ownership and active references.                                                                                                                       |
| `deleteExpenseAlias`      | Supply the alias `id`. Deletes only an owned link.                                                                                                                                                                                                                     |
| `addTransaction`          | A new suggested expense may carry `suggestedCategoryId` alongside its final `categoryId`. The server updates correction state atomically with posting. An optional `requestId` of 16 to 64 letters, digits, `-` or `_` makes a replay return the first transaction ID. |
| `decideExpenseRule`       | Supply the rule `id` and `action` of `accept`, `decline` or `undo`. Checks ownership and state. Acceptance rechecks active references.                                                                                                                                 |

[Alias matching](../../shared/expense-aliases.ts) trims and collapses whitespace
and lowercases the alias. The server accepts a nonempty normalized alias up to
60 characters and a nonempty payee up to 256 characters after whitespace cleanup.
The same alias may point to several targets. An identical alias and target
combination is rejected. Search returns all exact matches first, falling back
to prefixes only when there is no exact match.

## Category preference lifecycle

For each owner, normalized payee and account, [the counter](../../shared/expense-rules.ts)
tracks one suggested-to-chosen category pair at a time.

| Event                                                      | Result                                                                                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| First correction, or a different pair before the threshold | Start a run at one.                                                                                                                    |
| Same correction on another confirmed suggestion            | Increment to a maximum of three.                                                                                                       |
| Suggested category saved unchanged before three            | Delete the partial run.                                                                                                                |
| Third consistent correction                                | Offer a pending preference. Further saves leave pending and active rows alone.                                                         |
| **Use category**                                           | Mark the row active. Override the category of future matching targets for this payee and account, regardless of the original category. |
| **No thanks** or **Undo**                                  | Delete a pending or active row respectively. Later corrections can start a fresh run.                                                  |

A decision does not modify the underlying shortcut, existing transactions or
balances. The sheet shows one pending proposal at a time.

## Typed entries

[`parseTextEntry`](../../shared/text-entry.ts) turns one sentence of up to 200
characters into a [draft](../../shared/transaction-draft.ts). It is a pure
function of the text, the current time and the lists already loaded in the
sheet. It returns a draft with its `unresolved` fields, or a reason it could
not read the text. The sheet blocks saving while a field of the current
transaction type is unresolved.

| Part     | Rule                                                                                                                                                                                                                               | Left for the user                                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Type     | Expense unless a word says otherwise: `received` or `salary`, `transfer`, `lent`, `borrowed` or `repaid`.                                                                                                                          | `gave`, `sent`, `refund`, `owe` and mixed cues fail as unclear. The form does not change.                                         |
| Amount   | `k` after a number is thousands and `m` is millions. `K` before it is kwacha. Digits inside a saved name are part of the name.                                                                                                     | Two numbers, negatives, zero and malformed grouping. Two described amounts fail as several transactions.                          |
| Currency | Taken from the text, then the account. Never converted. An amount that does not match the selected account is withheld until the user picks a matching account or enters a new amount. This holds across account and type changes. | A mismatch, USD on a debt and any currency other than MWK or USD.                                                                 |
| Date     | Blantyre calendar. A past day is stored at noon in Blantyre. `on Monday` is the latest Monday, including today. `last Monday` is before today. `12 Dec` is the latest one.                                                         | Future dates, `5/12`, `last night`, a weekday inside a phrase, and a day and month whose next occurrence is nearer.               |
| Account  | Full name, then a word only one account has. Otherwise the account of a matching saved expense, or the only account in the typed currency.                                                                                         | No match, a tie, or an account word that may be part of the payee, as in `Airtel airtime`. A debt always asks unless it is named. |
| Category | Shortcut, then saved expense, then a category whose name covers the words. Accepted preferences apply as they do for chips.                                                                                                        | No match, or matches that disagree.                                                                                               |
| Person   | Full name of an active debt, then a word only one of them has. `borrowed 30k from Mary` sets the direction.                                                                                                                        | A tie, an unknown name, which the sheet offers as a new debt, and `borrowed Mary 30k`.                                            |

Unused words become the payee of an expense or income, or the note of a
transfer or debt.

## Release and rollback

These [Vite settings](../../.env.example) default to enabled. Set the literal
value `false` in the relevant build environment and rebuild the web client.

| Setting                      | Effect when disabled                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_QUICK_ADD_CONTEXT`     | Restore ordinary recents and frequency ordering while retaining amount matching.                                                           |
| `VITE_QUICK_ADD_PREFERENCES` | Hide proposals and active overrides and stop the client from tracking new suggestion selections for learning.                              |
| `VITE_QUICK_ADD_TEXT`        | Hide the text box. Manual entry, suggestions and shortcuts stay the same. The box stores nothing, so there is no data to clean up.         |
| `VITE_QUICK_ADD_TEMPLATES`   | Restore the original recent chips, including their amount-filling behavior. Hide shortcuts and preferences and disable contextual ranking. |

These switches control the client. The backend still prepares bootstrap data
and enforces ownership. Disabling a feature preserves stored rows. To roll
back, disable the affected behavior, rebuild, reload a fresh session and
verify manual entry and balances. Re-enable after the [regression checks](../testing/intelligent-quick-add.md)
pass. Request IDs have no switch. The field is optional on the server, so
older clients keep working, but a server without it rejects saves from a newer
client. Roll back the client first. Release the schema and functions alongside the client using the
[existing deployment process](../../README.md#vercel-deployment).
