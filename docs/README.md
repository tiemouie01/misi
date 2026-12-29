# Misi documentation

## Using Misi

- [Log expenses with Intelligent Quick Add](guides/intelligent-quick-add.md) — repeat an expense, keep a new amount, save a shortcut or undo a category preference.
- [Quick Add and your data](guides/quick-add-privacy.md) — understand where history is processed, what persists and how to remove a saved choice.
- [Changelog](../CHANGELOG.md) — see what shipped and when.

## Maintaining Misi

| If you need to…                                    | Start here                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| Run the app or configure Convex                    | [Project setup](../README.md#development)                           |
| Trace an expense from suggestion to save           | [Quick Add architecture](architecture/intelligent-quick-add.md)     |
| Check stored fields, mutations or rollout switches | [Preferences and configuration](reference/quick-add-preferences.md) |
| Understand why ranking runs on the device          | [ADR 0001](decisions/0001-local-first-predictions.md)               |
| Understand how a repeated save posts once          | [ADR 0002](decisions/0002-post-once-request-ids.md)                 |
| Verify a change before release                     | [Quick Add test guide](testing/intelligent-quick-add.md)            |

The [product specification](SPEC.html) includes planned work. The guides describe released behavior.
See [Contributing](../CONTRIBUTING.md) for the review process and [Security](../SECURITY.md) for private reporting.
