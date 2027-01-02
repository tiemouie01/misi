# Changelog

This log covers notable changes to Misi starting with Intelligent Quick Add.
Entries are grouped by deployment date, newest first.

## Unreleased

### Added

- Type a transaction such as `Fuel 50k NBS yesterday` in Quick Add to fill in the form. Misi marks anything it can’t settle, and you check and save the entry yourself. The text is read on your device. [See what you can type](docs/guides/intelligent-quick-add.md#type-a-transaction)

## 2026-12-20 — Intelligent Quick Add

### Added

- Enter an amount to find matching expenses in the selected currency. Choose a template to reuse a payee, category and account while keeping the amount you typed.
- Save shortcuts for regular expenses. If a name matches more than one expense, you choose which one to use.
- Quick Add can now suggest routines based on the time of day, weekday and payday cycle. A routine you just logged moves down the list for three hours.
- After three consistent category corrections, Misi offers to remember the category for that payee and account. You can decline or undo the preference. Past entries stay unchanged.

[Learn how to use Quick Add](docs/guides/intelligent-quick-add.md) · [How suggestions use your data](docs/guides/quick-add-privacy.md) · [PR #30](https://github.com/tiemouie01/misi/pull/30)

### Fixed

- The dashboard could briefly show the previous day as the start of a pay month while loading. Dashboard dates now use the Blantyre calendar consistently across time zones. [PR #31](https://github.com/tiemouie01/misi/pull/31)
