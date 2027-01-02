import { authClient } from '#/lib/auth-client'

export interface AuthState {
  isAuthenticated: boolean
  token: string | null
}

/** The latest auth answer the client has seen, starting with SSR's. */
let lastKnownAuth = false
/** True once SSR or a client check has established the current auth state. */
let authSettled = false
/** Coalesces concurrent auth checks (e.g. preload + click + redirect). */
let inFlightAuth: Promise<AuthState> | null = null

export function syncClientAuth(isAuthenticated: boolean) {
  lastKnownAuth = isAuthenticated
  authSettled = true
}

/** Forces the next client navigation to re-verify auth if no session is held. */
export function invalidateClientAuth() {
  authSettled = false
}

/**
 * Resolves auth for client navigations without blocking every unauthenticated
 * route transition on redundant server round-trips.
 */
export async function resolveClientAuth(
  fetchToken: () => Promise<string | null>,
): Promise<AuthState> {
  // The store is typed loosely; it holds what `useSession()` returns.
  const session: ReturnType<typeof authClient.useSession> =
    authClient.$store.atoms.session.get()
  if (session.data) {
    lastKnownAuth = true
    authSettled = true
    return { isAuthenticated: true, token: null }
  }

  if (authSettled && !lastKnownAuth) {
    return { isAuthenticated: false, token: null }
  }

  inFlightAuth ??= (async () => {
    try {
      const token = await fetchToken()
      const isAuthenticated = !!token
      lastKnownAuth = isAuthenticated
      authSettled = true
      return { isAuthenticated, token }
    } catch {
      return { isAuthenticated: lastKnownAuth, token: null }
    } finally {
      inFlightAuth = null
    }
  })()

  return inFlightAuth
}
