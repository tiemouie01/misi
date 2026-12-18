#!/usr/bin/env node

/**
 * Vercel build: deploy Convex with CONVEX_DEPLOY_KEY, then build the app.
 * CONVEX_DEPLOYMENT must not be set in CI — it forces user-token auth and fails.
 */

const deployKey = process.env.CONVEX_DEPLOY_KEY?.trim()

if (!deployKey) {
  console.error(`
Missing CONVEX_DEPLOY_KEY.

Set a production key only in Vercel Production and a preview deploy key
only in Vercel Preview. Generate these separately in the Convex dashboard.

Do not put that value in CONVEX_DEPLOYMENT. Remove CONVEX_DEPLOYMENT from
Vercel env vars if it is set.
`)
  process.exit(1)
}

if (!deployKey.startsWith('prod:') && !deployKey.startsWith('preview:')) {
  console.error(`
CONVEX_DEPLOY_KEY looks invalid.

Expected a deploy key like:
  prod:knowing-shrimp-222|eyJ...
  preview:team:project|eyJ...

Got a value that does not start with prod: or preview:.
If you pasted the key into CONVEX_DEPLOYMENT instead, move it to CONVEX_DEPLOY_KEY.
`)
  process.exit(1)
}

const {
  VERCEL_ENV,
  VERCEL_GIT_COMMIT_SHA,
  VERCEL_GIT_REPO_OWNER,
  VERCEL_GIT_REPO_SLUG,
} = process.env
if (deployKey.startsWith('prod:') && VERCEL_ENV !== 'production') {
  console.error('Production Convex keys are restricted to production builds.')
  process.exit(1)
}

const preview = deployKey.startsWith('preview:')
if (preview && VERCEL_ENV !== 'preview') {
  console.error('Preview Convex keys are restricted to preview builds.')
  process.exit(1)
}

if (VERCEL_GIT_COMMIT_SHA && VERCEL_GIT_REPO_OWNER && VERCEL_GIT_REPO_SLUG) {
  process.env.VITE_SOURCE_URL ||= `https://github.com/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}/tree/${VERCEL_GIT_COMMIT_SHA}`
}

// Local/dev selection must not override deploy-key auth on Vercel.
delete process.env.CONVEX_DEPLOYMENT

const { spawnSync } = await import('node:child_process')

const result = spawnSync(
  'pnpm',
  [
    'exec',
    'convex',
    'deploy',
    '--cmd-url-env-var-name',
    'VITE_CONVEX_URL',
    '--cmd',
    preview
      ? 'node scripts/configure-preview.mjs && pnpm run build'
      : 'pnpm run build',
  ],
  {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  },
)

process.exit(result.status ?? 1)
