# ADR 0001 — Rank Quick Add suggestions on the device

**Accepted on 2026-12-20** · [Implementation in PR #30](https://github.com/tiemouie01/misi/pull/30)

## Context

A person entering a minibus fare may have only a few seconds. They need to
recognize the right expense, correct a category and know exactly when their
balance will change. Misi already loads recent expense history and supports
MWK and USD accounts. The digits alone cannot identify the currency or the
intended expense.

## Decision

Use deterministic TypeScript rules to rank templates in the browser. Convex
prepares eligible groups from the signed-in user’s history and stores shortcuts
and correction state. Rank with the amount, currency and local context already
available to the sheet. Keep manual entry available with sparse history.

Require an explicit save for every transaction and an explicit acceptance
before a learned category takes effect. Reuse the existing authenticated
transaction mutation for balance changes. Allow the user to undo a preference
without rewriting the ledger.

## Alternatives considered

| Approach                                  | Trade-off                                                                                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the three most frequent recents only | Small response, but typing a fare cannot surface a match outside those three.                                                                                   |
| Ask the server to rank on each edit       | Reduces client work but makes keypad feedback depend on network latency and adds requests for partial entries.                                                  |
| Send history to a hosted model            | Could interpret ambiguous text, but this flow already has structured inputs. A hosted model would add data disclosure, inference cost and another failure mode. |

## Consequences

Matching needs no per-key lookup or inference service. Fixed inputs support
repeatable tests. Users can still choose an unexpected expense or correct a
prediction. A single set of rules can miss unusual schedules, and loading
enough candidates for local ranking increases the amount of data cached on
the device.

Revisit this decision if measured bootstrap size or input latency becomes a
problem, or if a future entry mode requires interpreting unstructured input.
Evaluate any new data transfer separately. Preserve manual entry, ownership
checks and explicit posting.

[Architecture](../architecture/intelligent-quick-add.md) · [Data handling](../guides/quick-add-privacy.md) · [Verification](../testing/intelligent-quick-add.md)
