# Verify Intelligent Quick Add

Run the automated suite first. The browser scenarios below exercise the real
sheet, signed-in sessions and persisted balances. They are separate from
`pnpm test`.

## Automated checks

Use Node 24 and pnpm 10.24.0, matching [CI](../../.github/workflows/ci.yml).
From the repository root, follow [project setup](../../README.md#development)
and run the focused checks.

```bash
node --experimental-strip-types --test shared/one-tap-recents.test.ts shared/expense-aliases.test.ts shared/quick-add-context.test.ts shared/calculator.test.ts shared/fx.test.ts shared/transaction-draft.test.ts shared/text-entry.test.ts
TZ=UTC node --experimental-strip-types --test shared/dashboard-dates.test.ts
TZ=Africa/Blantyre node --experimental-strip-types --test shared/dashboard-dates.test.ts
```

The [seven-day replay](../../shared/quick-add-context.test.ts) builds the history
in chronological order. It checks sparse history, morning priority, the
post-save cooldown and evening recovery. It also exercises weekday, midnight,
payday and correction logic. The [date regressions](../../shared/dashboard-dates.test.ts)
cover pay-month boundaries and relative labels around New Year.

Before merging, run the full checks with the development environment configured.

```bash
pnpm test
node --test .github/tooling-patch.test.mjs
pnpm typecheck
pnpm lint
pnpm build
```

## Browser setup

1. Use an [isolated development or preview deployment](../../README.md#convex-development).
   Confirm the app and Convex URLs point to the same environment. Use synthetic
   data and two separate browser profiles for users A and B.
2. Give A two MWK accounts named Cash and NBS and a USD account named Dollar.
   Set a valid USD rate. Record initial balances and transaction counts. Leave
   B’s history empty for a cold start.
3. Under A, log Minibus for K1,500 on Cash, Puma Fuel for K50,000 on NBS,
   Dollar fare for USD 1,500 on Dollar and Corner Café under Groceries on Cash.
   Use distinct active accounts and categories. Record balances again after setup.
4. Use a desktop browser with keyboard support and repeat key interactions at
   a 390 × 844 viewport. Use **N** to open a new expense with the keyboard.
   Confirm saved results after a reload, once the backend has acknowledged the write.

## Scenarios and expected results

### AI-001 and AI-002 — Amount matching and templates

- On B, open an expense with no history. Manual entry works. Cancel and confirm
  the transaction count and balances are unchanged.
- On A, choose Cash and enter `1500`. Minibus ranks ahead of nonmatches.
  Clear with **Delete**, select Dollar, then enter the same digits. Dollar fare
  is eligible and Minibus is absent. Clearing restores the starting list. At
  most three chips appear. In the network inspector, typing alone should send
  no suggestion request or Convex mutation.
- Select NBS with an empty keypad. Enter `12500+12500` and choose Puma Fuel.
  If the template is outside the top three, use an isolated history with only
  the fuel expense. The expression stays intact and **Log expense** shows
  K25,000. Save once. Expect one new expense and a K25,000 debit to NBS only.

### AI-003 — Shortcut ownership and conflicts

1. Create `food` for Corner Café and a second `FOOD` shortcut for another
   expense. Check that duplicating the exact target fails.
2. Sign out and back in. Search for `FoOd`. Both choices appear. Choosing one
   fills its details without posting. Rename or relink one, reload, then remove it.
3. Under B, confirm A’s shortcuts and preferences are absent. In an isolated
   authenticated integration test, submit A’s fixture IDs as B to
   `saveExpenseAlias`, `deleteExpenseAlias` and `decideExpenseRule`.
   Expect rejection and verify A’s records did not change.
4. For the archive case, give a separate test account K400 and spend exactly
   K400 from it. Save a shortcut, then archive the zero-balance account.
   Verify it is absent from suggestions and the link shows **Unavailable**.
   Relink or remove it. Check that a shortcut in a different currency cannot
   replace the account while digits are present.

### AI-004 — Context and cooldown

Use a fresh fixture. For each of the previous three days, log Minibus at
07:15 and 17:15 Blantyre time. On the previous day, also log Lunch at
12:00, Market at 13:00 and Airtel at 14:00 using active accounts and categories.
These give the sheet three alternatives during the cooldown. Use a controlled browser
clock after sign-in and open a fresh sheet at each time.

| Time  | Expected result with an empty keypad                       |
| ----- | ---------------------------------------------------------- |
| 07:15 | Minibus leads the morning suggestions. Select and save it. |
| 07:16 | The confirmed fare moves below the three alternatives.     |
| 17:15 | Minibus returns to the evening suggestions.                |

With fewer alternatives a recently logged fare can remain visible. An exact
typed amount can still promote it. Check the [ranking rules](../architecture/intelligent-quick-add.md)
before treating either behavior as a failure.

### AI-005 — Correction, acceptance and undo

1. Select the Corner Café shortcut on Cash. Change Groceries to Eating out,
   then cancel. No transaction or correction should be recorded.
2. Repeat with the same shortcut, payee and account, saving three separate
   expenses. After saves one and two, expect no proposal. After the third,
   reopen Quick Add. Expect **Use category** and **No thanks**.
3. Record balances and transaction IDs, amounts and categories. Accept the
   preference and select the shortcut again. Expect Eating out. Choose
   **Category preferences → Undo** and reselect the shortcut. Expect Groceries.
   Confirm the recorded ledger and balances are identical.
4. Trigger another proposal and choose **No thanks** on mobile. Reopen the
   sheet and confirm the proposal is gone. One new correction alone should
   not immediately bring it back.

### AI-006 — Drafts and posting once

The [draft tests](../../shared/transaction-draft.test.ts) round-trip each
transaction type and check request comparison. Check posting through two
authenticated test clients, A and B. Compare rows, balances, debts and
preferences before and after every step.

1. Post an expense, income, transfer and debt movement as A, each with a new
   `requestId`. Repeat each call in sequence and several times at once.
   Expect the first transaction ID every time, one row and one balance impact.
2. Repeat for a movement that creates a debt, one that restores an archived
   debt and a corrected suggestion. Expect one debt and one correction.
   Archive the restored debt again before a replay. It stays archived.
3. Reuse a posted ID with another amount, category, account, note or date.
   Expect a message that the entry is already saved, and no change.
4. Edit the entry, merge its debt or archive its account, then replay the
   original call. Expect the first ID and no change. Delete the entry and
   replay. Expect a rejection and no new row.
5. Send A’s ID as B with B’s own accounts. B’s entry posts and A’s is untouched.
6. In the browser, pay more from savings than the savings balance holds. The
   sheet reopens with the error. Correct it and save. Expect one entry. Log two
   more in a row and expect both.

### AI-007 — Typed entries

The [parser tests](../../shared/text-entry.test.ts) cover each rule in four time
zones, plus generated and very long input. In the browser, use Cash and NBS
Bank in MWK, Dollar in USD and a debt named Mary. Record balances first.

1. Type `Fuel 50k NBS yesterday` and press **Enter**. Expect K50,000, NBS Bank,
   yesterday and a request to check the category. The network inspector shows
   no request or Convex message, and saving is blocked. Choose a category and
   save. Reload and expect one entry on the previous Blantyre day and exactly
   K50,000 less in NBS Bank. Repeat with the browser set to Los Angeles and
   Auckland time.
2. Type `Groceries $10 NBS`. Expect no amount and a currency check. Switch
   between the accounts and to **Transfer** and **Debt**. The entry can never be
   saved as K10 or a converted amount. Selecting Dollar brings back $10.
   Repeat with `lent Mary $10 from cash`.
3. Save `lent Mary 30k from NBS`, then `Mary repaid 10k into cash`. Expect a
   K20,000 debt and matching account balances. Save a transfer and check both sides.
4. Fill in part of the form, then type `Lunch 15k, bus 5k`, `hello there` and
   `gave Mary 30k`. Each shows a message and leaves the form as it was. Finish
   the entry by hand. Cancel another filled entry and expect no change.
5. Use only the keyboard. Focus moves to the first check, or to the save button
   if there is none. Holding **Enter** in the text box must not save the entry.
   At 390 × 844, opening the sheet must not raise the phone keyboard.
6. Open an edit and a debt’s **Add movement**. Neither shows the text box.

## Failure and release checks

- **Slow connection.** In a test harness, delay outbound Convex WebSocket
  messages before submitting twice rapidly. Check that the server has no new
  transaction while the messages are held. Release the messages and verify one
  mutation, one row and one balance impact. A browser’s offline toggle may
  leave an existing socket connected.
- **Rejected save.** In an isolated fixture, submit an expense with an invalid
  category reference through an authenticated test client. Check that the
  expense, balance and correction count all remain unchanged.
- **Dashboard hydration.** Test a cycle starting on 1 December with the browser
  set to UTC and then Africa/Blantyre. Compare the server-rendered sidebar
  before scripts load with the interactive page. Both should show 1 Dec – 31 Dec
  and the same day number. Reload, inspect the console for React hydration
  errors and check that opening and cancelling Quick Add still works.
- **Rollback.** Rebuild with each [feature switch](../reference/quick-add-preferences.md#release-and-rollback)
  disabled in turn. Confirm the expected fallback and that manual posting still works.

Capture the commit, environment, time zone, observed results and any failures.
For performance checks, measure opening the sheet through backend confirmation,
including edits. Report the sample size, median and p95 by entry mode. Separate
scripted timings from real user observations. Keep credentials and real financial
data out of screenshots and logs. Remove only the test records you created and
verify that balances return to their starting values.
