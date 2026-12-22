# Misi

Misi is a cycle-based personal finance app built with TanStack Start, Convex,
and Better Auth.

## Documentation

[Use Intelligent Quick Add](docs/guides/intelligent-quick-add.md) to repeat
expenses, save shortcuts and manage category suggestions. Read
[how Quick Add uses your data](docs/guides/quick-add-privacy.md) or browse the
[documentation index](docs/README.md) for architecture, configuration and tests.

See the [changelog](CHANGELOG.md) for released changes.

## License and source

Copyright © 2026 Timothy Miamba and Misi contributors.

Misi is free software under the [GNU Affero General Public License version 3
only](LICENSE) (`AGPL-3.0-only`). You may use, modify and redistribute it under
those terms. It comes without warranty, to the extent permitted by law.
[Third-party materials](THIRD_PARTY_NOTICES.md) retain their own licenses.
See the [trademark policy](TRADEMARK.md) for the Misi name and logo.

If you run a modified version over a network, prominently offer every remote
user free access to the corresponding source for that version under the AGPL.
Include your modifications and the scripts needed to build and run them.
Keep credentials and user data private.

The landing page, login page and app Settings link to the source. Vercel GitHub
builds use the deployed commit by default. For other deployments, set
`VITE_SOURCE_URL` before building to a public archive or commit matching the
running version, including any backend changes. Test the link while signed out.
Update it for each release. A link to an unmodified upstream repository does
not cover local changes.

Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md)
before contributing. [Report vulnerabilities privately](SECURITY.md).

## Development

Prerequisites: Node 24 and pnpm 10.24.0.

1. Install dependencies and create a local env file:

```bash
pnpm install
cp .env.example .env.local
```

2. Start a local Convex development deployment (this populates
   `CONVEX_DEPLOYMENT` and `VITE_CONVEX_URL` in `.env.local`):

```bash
pnpm exec convex dev
```

3. In another terminal, configure the required [authentication
   variables](#authentication-configuration) on your Convex deployment, then
   start the web app at `http://localhost:3000`:

```bash
pnpm dev
```

Keep `pnpm exec convex dev` running alongside `pnpm dev` while developing.

## Convex development

Set `VITE_CONVEX_URL` in `.env.local` to the public `*.convex.cloud` URL for
the Convex deployment you are using. `VITE_CONVEX_SITE_URL` is optional when
that URL follows Convex's standard `*.convex.cloud`/`*.convex.site` naming.

Running `pnpm exec convex dev` selects or creates a local development
deployment and writes `CONVEX_DEPLOYMENT` and `VITE_CONVEX_URL` to `.env.local`.

`CONVEX_DEPLOYMENT` is a local development setting. Do not use it as the
Vercel deploy credential.

## Authentication configuration

Authentication is hosted by the Convex Better Auth component. Set these
variables on the Convex deployment, not in the web app's `.env.local`:

```bash
pnpm exec convex env set SITE_URL http://localhost:3000
pnpm exec convex env set BETTER_AUTH_SECRET '<a long random secret>'
```

`SITE_URL` must be the public origin where Misi is served. For production,
set it to the production HTTPS origin. Generate a different secret for each
deployment and keep it out of source control.

Google sign-in is optional. Configure both variables together, or leave both
unset:

```bash
pnpm exec convex env set GOOGLE_CLIENT_ID '<client id>'
pnpm exec convex env set GOOGLE_CLIENT_SECRET '<client secret>'
```

The Google OAuth redirect URI is
`<SITE_URL>/api/auth/callback/google`. Set `VITE_GOOGLE_AUTH_ENABLED=true` in
the web app only after both Google credentials are present on Convex.

## PostHog (optional)

Set `VITE_POSTHOG_KEY` in `.env.local` to enable analytics on authenticated app
routes. The default host is `https://us.i.posthog.com`; set `VITE_POSTHOG_HOST`
for another PostHog Cloud region or a self-hosted instance.

## Production builds

Build and run the Nitro server locally with:

```bash
pnpm build
node .output/server/index.mjs
```

The production artifact is `.output/server/index.mjs`, not `dist/server`.
`VITE_CONVEX_URL` and other `VITE_*` variables are baked into the client and
SSR bundles at build time. Only the server-side Better Auth helper
(`src/lib/auth-server.ts`) reads runtime `VITE_CONVEX_URL` and
`VITE_CONVEX_SITE_URL` values from `process.env`, so configure the target
Convex deployment before building rather than overriding it at runtime.

## Vercel deployment

`vercel.json` uses `pnpm run vercel-build`. That script deploys the Convex
functions and then builds the app, so configure a Convex deploy key in Vercel:

```text
CONVEX_DEPLOY_KEY=prod:...    # production
CONVEX_DEPLOY_KEY=preview:... # preview
```

In Convex project settings, generate a preview deploy key for Vercel Preview.
Keep production URLs, auth secrets, analytics and OAuth settings out of Preview.
Convex supplies the backend URLs during the build. Before pushing functions,
the preview build sets `SITE_URL` to the unique Vercel deployment URL and
initializes a random `BETTER_AUTH_SECRET` if missing. Use that deployment URL
for email sign-in. Each branch reuses its own preview backend, so use synthetic
data and separate test credentials.

Scope the production key exclusively to Production. The script rejects
production keys unless `VERCEL_ENV=production` and rejects preview keys unless
`VERCEL_ENV=preview`. Enable Vercel system variables and Git fork protection.
Never share production keys with preview builds, even when the build script
rejects them. Development keys are rejected. Do not set `CONVEX_DEPLOYMENT` in
Vercel; it selects user-token auth and is not the CI credential used by the
build script. Configure Convex deployment variables such as `SITE_URL`,
`BETTER_AUTH_SECRET`, and the optional Google credentials through the Convex
dashboard or `pnpm exec convex env set`.

## Verification

Run the full local checks before shipping (ensure `VITE_CONVEX_URL` is set in
`.env.local` or the environment before running `pnpm build`):

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm check
pnpm build
```
