# ADR 0002 — Post each new entry once with a request ID

**Accepted on 2026-12-29** · [Architecture](../architecture/intelligent-quick-add.md#4-post-once)

## Context

Saving a new entry adds a row and moves a balance. It can also create a debt,
restore one or count a category correction. Repeating the save repeats all of
that. The sheet ignores a second tap, but the server could not tell a retry
from a second purchase of the same value.

## Decision

The client gives each intended entry a random request ID. The server records
the ID with the owner and the posted transaction, in the same mutation as the
entry itself. A replay returns the first transaction ID and writes nothing.

Store a SHA-256 hash of the submitted fields next to the ID. A replay with
different fields is rejected with a message, because returning the first entry
would silently drop the user’s edit. The hash leaves out the corrected
suggestion and a debt movement’s payee, since neither is stored from the
request. An absent flag equals a false one.

Keep the record when the transaction is deleted, and reject its replay.

## Alternatives considered

| Approach                                       | Trade-off                                                                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Compare a replay with the stored transaction   | Needs no hash, but a replay fails once the entry is edited or its debt is renamed or merged.                               |
| Store the submitted fields                     | Could name the field that differs, but keeps a second copy of the payee, amount and note, even after the entry is deleted. |
| Put the request ID on the transaction          | Saves a table, but deleting the entry forgets the ID and a late replay posts it again.                                     |
| Treat entries with the same details as repeats | Needs no ID, but blocks two real fares of the same value.                                                                  |
| Return the old ID after deletion               | Simpler for the client, but Misi would report an entry as logged when it is not in the ledger.                             |

## Consequences

Any later way of entering transactions can retry safely by keeping its request
ID. The table grows by one small row for each new entry and nothing expires it.
A hash is not encryption. Someone with database access could confirm a guess at
the exact details. A replay sent after the user deletes the entry shows an
error, and logging it again takes a new entry.
