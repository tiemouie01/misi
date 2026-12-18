import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'

// convex deploy --cmd runs after the branch backend is allocated and before
// convex/auth.ts is evaluated. Target only the deployment assigned by Convex.
const { VERCEL_ENV, VERCEL_URL, CONVEX_DEPLOY_KEY, VITE_CONVEX_URL } =
  process.env
if (
  VERCEL_ENV !== 'preview' ||
  !CONVEX_DEPLOY_KEY?.startsWith('preview:') ||
  !VERCEL_URL?.match(/^[a-z0-9.-]+$/i)
) {
  throw new Error('Expected a Vercel preview URL and a Convex preview key.')
}
const deployment = VITE_CONVEX_URL?.match(
  /^https:\/\/([a-z0-9-]+)\.convex\.cloud\/?$/,
)?.[1]
if (!deployment) throw new Error('Missing Convex preview deployment URL.')

function convexEnv(args, input) {
  return execFileSync(
    'pnpm',
    ['exec', 'convex', 'env', '--deployment', deployment, ...args],
    {
      input,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
}

const names = convexEnv(['list', '--names-only']).split(/\s+/)
if (!names.includes('BETTER_AUTH_SECRET')) {
  convexEnv(['set', 'BETTER_AUTH_SECRET'], randomBytes(32).toString('hex'))
}
convexEnv(['set', 'SITE_URL', 'https://' + VERCEL_URL])
