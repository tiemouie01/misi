# Log an expense with Intelligent Quick Add

Open **Add transaction** or press **N** while you’re outside a text field or dialog.
Choose **Expense**. Selecting a suggestion fills in the form. You can still change
any field before you select **Log expense**.

## Repeat an expense or change the amount

| What you want to do                                          | What to do first                                                                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Pay the usual K1,500 minibus fare                            | Leave the keypad empty and select **Minibus**. Check the suggested amount and account.                                      |
| Spend K25,000 at a fuel station where you last spent K50,000 | Enter `25000` first. Select the fuel station to reuse its details and keep K25,000.                                         |
| Start over with the original suggestions                     | Hold the keypad’s delete button or press **Delete** on your keyboard. Clearing the amount leaves the other fields in place. |

The keypad also accepts calculations. In this example, **Puma Fuel** fills in
the transport category and NBS account. The sum stays on screen and the save
button shows the total.

![Quick Add showing 12,500 plus 12,500, Puma Fuel, NBS and a K25,000 total](../assets/intelligent-quick-add/05-template.png)

Before saving, check **From account**, the currency above the amount, the category
and the payee under **More details**. Close the sheet or press **Escape** to cancel.

### Why a match might be missing

- **Currency matters.** Select the intended account before typing. A USD 1,500
  entry can match a dollar expense even if you also have a K1,500 fare.
  [See the USD example](../assets/intelligent-quick-add/04-currency.png).
- **Only three suggestions fit.** An exact amount gets priority. If the expense
  you want is missing, enter it manually or use a saved shortcut.
- **History matters.** Suggestions draw on the last 90 days of eligible expenses.
  A new account may have none. Archived accounts and categories are unavailable.

## Save a shortcut

Suppose you use `food` for both a café and a lunch spot. You can save both
under that name and choose between them each time.

1. Log an expense with a payee, category and account if you have no templates yet.
2. Open a new expense and select **Shortcuts → New shortcut**.
3. Enter `food`, choose the **Expense template** for Corner Café and select **Save shortcut**.
4. Repeat for Lunch. Next time, enter the amount and open **Shortcuts**.
   Search for `FOOD` and choose the row with the right payee and account.

![A search for FOOD offers Corner Café under Groceries and Lunch under Eating out](../assets/intelligent-quick-add/06-shortcuts.png)

Search ignores case and extra spaces. An exact name takes priority over names
that start with the same letters. If a shortcut uses another currency, clear
the amount before choosing it, then enter the amount in that currency.

To rename or relink a shortcut, select the pencil beside it and save your changes.
To delete it, open the editor, select the trash icon and confirm **Remove**.
An **Unavailable** shortcut can be relinked or removed. Saved links can outlast
the 90-day history window.

## Why the suggestions change during the day

Once the same expense appears on three different days, Misi can use your
routines to order the list. It considers frequency, weekday, time in Blantyre
and where you are in your payday cycle. Until then, you’ll see frequent recents.

| Morning                                                                                                                              | Just after logging the fare                                                                                                                                                  | Evening                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [![Minibus appears first at K1,500](../assets/intelligent-quick-add/01-morning.png)](../assets/intelligent-quick-add/01-morning.png) | [![Puma Fuel, Dollar fare and Lunch replace the logged fare in the top three](../assets/intelligent-quick-add/02-logged.png)](../assets/intelligent-quick-add/02-logged.png) | [![Minibus returns to the first position](../assets/intelligent-quick-add/03-evening.png)](../assets/intelligent-quick-add/03-evening.png) |

A routine you just logged moves down the list for three hours. You can still
log it again, including by typing its exact amount. No expense is scheduled
or saved automatically.

## Teach Misi a category and undo it

If Corner Café comes up as **Groceries**, change it to **Eating out** before
saving. After three matching corrections for Corner Café on Cash, the next
new expense offers a preference.

<img src="../assets/intelligent-quick-add/08-mobile.png" width="320" alt="Mobile prompt to suggest Eating out for Corner Café, with Use category and No thanks buttons">

- **Use category** applies Eating out to future suggestions for this payee on
  Cash. The same payee on another account keeps its own category.
- **No thanks** discards the proposal. Another run of corrections can prompt a new one.
- **Category preferences → Undo** removes an accepted preference.
  [See the Undo control](../assets/intelligent-quick-add/09-accepted.png).

These actions leave past expenses and balances unchanged.
[Learn what Misi stores and how to manage it](quick-add-privacy.md).

_All examples use synthetic transactions. Screenshots show the released app with a test account._
