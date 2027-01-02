# Quick Add and your data

Misi uses patterns in your saved expenses to suggest what you might enter next.
The ranking runs on your device. It uses fixed rules and does not send your
transactions to an external AI model. You decide whether to save each expense.

## What goes where?

| Data                                 | What Misi does with it                                                                                                                                                                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved expenses                       | Convex, Misi’s backend, prepares suggestions from your expense history. The app receives payees, account and category references, amounts, usage counts and dates. The 90-day suggestion window does not delete older ledger entries.                          |
| Keypad entries and shortcut searches | The app compares them with data it already has. Typing does not issue a suggestion lookup. Saving an expense or shortcut sends the corresponding details to Convex.                                                                                            |
| Typed transactions                   | The app reads the text on your device with fixed rules. It does not send or save the sentence. Saving the entry sends the details in the form to Convex, like any other entry.                                                                                 |
| Shortcuts                            | Convex saves the name and its payee, category and account under your user identity. The link remains available across sign-ins.                                                                                                                                |
| Category corrections                 | Before a prompt appears, Convex stores a count, the suggested and chosen categories, payee and account for matching corrections on saved expenses. After three, you can accept or dismiss the proposal.                                                        |
| Save receipts                        | For each new entry, Convex stores a random ID, a one-way fingerprint of the details and a link to the transaction. This stops a repeated save from posting twice. The receipt stays if you delete the transaction. It holds no readable amount, payee or note. |
| Browser data                         | Misi can cache pages and query results on the device, including expense details. Use **Sign out** on a shared device. Signing out clears Misi’s cached pages and query data.                                                                                   |

Misi only restores [saved query results](../../src/integrations/tanstack-query/persist.ts)
if the cache is at most seven days old. That limit does not automatically erase
data from your browser after seven days.

Ranking works with loaded data. A connection is needed to confirm writes.
Administrators can also enable [optional PostHog analytics](../../README.md#posthog-optional)
for the app. That setting is separate from how Quick Add ranks expenses.
The text box, its result and names it offers for a new debt are marked so that
PostHog leaves them out of click tracking and session recordings. Other parts of
the form are not. The save button shows the amount and **More details** can show
the payee, however you entered them.

## What can I remove?

- **A shortcut.** Open **Shortcuts**, select the pencil, choose the trash icon
  and confirm **Remove**. The original expense can still appear in recents.
- **A proposal.** Select **No thanks** to delete that proposal. This leaves
  future learning enabled.
- **An accepted preference.** Open **Category preferences** and select **Undo**.
  The next suggestion uses ordinary ranking again. It may still offer the same
  category if that is what you often choose.

These controls do not edit past transactions. Closing an expense without saving
does not count as a correction. There is no separate control for clearing a
partial correction count before it becomes a proposal.

[Return to the Quick Add guide](intelligent-quick-add.md) · [Technical reference](../reference/quick-add-preferences.md)
