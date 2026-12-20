# Contributing to Misi

Follow the [code of conduct](CODE_OF_CONDUCT.md). Use the issue templates for
bugs and proposals. For security issues use [private reporting](SECURITY.md).
Only use synthetic financial data in examples, tests and screenshots.

1. Fork the repository and branch from `main`. Follow the [setup guide](README.md)
   with Node 24, pnpm 10.24.0 and your own development deployment.
2. Include tests for changed behavior. Run `pnpm typecheck`, `pnpm lint`,
   `pnpm test` and `pnpm build`. Do not run the Vercel deployment script for tests.
3. Open a pull request describing the change and how you verified it. Identify
   all authors, third-party sources, licenses and any required notices.
4. For original code, artwork or documentation, each external contributor must
   post the acceptance statement in the [CLA](CLA.md) on the pull request.
   This allows the owner to offer commercial licenses alongside the AGPL.
   Issue reports and ordinary discussion do not require a CLA.

## Documenting feature changes

Review the [documentation index](docs/README.md) when preparing a pull request.
Include applicable updates alongside the code.

- [ ] Explain changed behavior in the user guide. Use synthetic screenshots for flows that benefit from them.
- [ ] Update the technical reference, privacy explanation and verification steps when data handling, controls or defaults change.
- [ ] Record significant trade-offs in a decision record and keep the product specification consistent with shipped behavior.
- [ ] Add a user-facing entry under [Unreleased](CHANGELOG.md#unreleased) for notable changes. At release, move it under the deployment date and link the pull request.
- [ ] Check relative links, images and diagrams in rendered Markdown. Record test results and known limits in the pull request.

## Maintainer review

Before merging, check the diff, CI results, authorship, licenses and each
contributor's own acceptance comment. Record links to those comments and
the agreement revision in the review. Recheck after changes. Hold the merge
if rights are unclear. Dependency updates remain subject to upstream licenses.
Never approve an untrusted preview with production credentials.
