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

## Release and rollback

These [Vite settings](../../.env.example) default to enabled. Set the literal
value `false` in the relevant build environment and rebuild the web client.

| Setting                      | Effect when disabled                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_QUICK_ADD_CONTEXT`     | Restore ordinary recents and frequency ordering while retaining amount matching.                                                           |
| `VITE_QUICK_ADD_PREFERENCES` | Hide proposals and active overrides and stop the client from tracking new suggestion selections for learning.                              |
| `VITE_QUICK_ADD_TEMPLATES`   | Restore the original recent chips, including their amount-filling behavior. Hide shortcuts and preferences and disable contextual ranking. |

These switches control the client. The backend still prepares bootstrap data
and enforces ownership. Disabling a feature preserves stored rows. To roll
back, disable the affected behavior, rebuild, reload a fresh session and
verify manual entry and balances. Re-enable after the [regression checks](../testing/intelligent-quick-add.md)
pass. Request IDs have no switch. The field is optional on the server, so
older clients keep working, but a server without it rejects saves from a newer
client. Roll back the client first. Release the schema and functions alongside the client using the
[existing deployment process](../../README.md#vercel-deployment).
