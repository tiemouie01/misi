import { convexQuery } from '@convex-dev/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'

import { api } from '../../../convex/_generated/api'
import { AppProviders } from '#/components/app/app-providers'
import { SourceLink } from '#/components/source-link'
import { AccountSection } from '#/components/settings/account-section'
import { AccountsSection } from '#/components/settings/accounts-section'
import { AppearanceSection } from '#/components/settings/appearance-section'
import { CycleSection } from '#/components/settings/cycle-section'
import { ManageSection } from '#/components/settings/manage-section'
import { MoneySection } from '#/components/settings/money-section'
import { QuickAddDefaultsSection } from '#/components/settings/quick-add-defaults-section'

const bootstrapQuery = convexQuery(api.misi.bootstrap, {})

export const Route = createFileRoute('/app/settings')({
  loader: async ({ context }) => {
    const data = await context.queryClient.ensureQueryData(bootstrapQuery)
    if (data === null || !data.settings?.onboardedAt) {
      throw redirect({ to: '/onboarding' })
    }
  },
  component: SettingsPage,
})

function SettingsPage() {
  return (
    <AppProviders>
      <main className="page-wrap py-6 sm:py-8">
        <header>
          <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-sea-ink sm:text-4xl">
            Settings
          </h1>
        </header>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
          <ManageSection />
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6">
            <MoneySection />
            <CycleSection />
            <AccountsSection />
            <QuickAddDefaultsSection />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6">
            <AppearanceSection />
            <AccountSection />
            <SourceLink />
          </div>
        </div>
      </main>
    </AppProviders>
  )
}
