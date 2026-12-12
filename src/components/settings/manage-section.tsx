import { Link, linkOptions } from '@tanstack/react-router'
import { ChevronRight, Tags, Wallet } from 'lucide-react'

import { GlassTile } from '#/components/app/home-glass'
import { Bead } from '#/components/debts/glass-list'

const PAGES = [
  {
    link: linkOptions({ to: '/app/categories' }),
    icon: Tags,
    label: 'Categories',
    hint: 'Organise spending into needs and wants',
  },
  {
    // Income sources is a task overlay on the /app layout; open it here
    // rather than via /app/income-sources, which redirects to Home.
    link: linkOptions({
      to: '/app/settings',
      search: { task: 'income-sources' },
    }),
    icon: Wallet,
    label: 'Income sources',
    hint: 'Set expected income and savings per cycle',
  },
]

/** Links to the other settings pages, as tiles of dark-water glass. */
export function ManageSection() {
  return (
    <section
      aria-label="Manage"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 xl:col-span-full"
    >
      {PAGES.map(({ link, icon: Icon, label, hint }) => (
        <GlassTile key={label} className="relative min-w-0 rounded-[24px] p-0">
          <Link
            {...link}
            className="group flex flex-1 items-center gap-3 rounded-[inherit] p-4 no-underline -outline-offset-2 transition-colors hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-lagoon focus-visible:outline-solid sm:p-5"
          >
            <Bead color="var(--water-light)" className="text-white">
              <Icon className="size-[1.125rem]" />
            </Bead>
            <span className="min-w-0 flex-1 text-white">
              <span className="block font-bold">{label}</span>
              <span className="hidden text-[0.8rem] text-white/85 sm:block">
                {hint}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-white/85 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </Link>
        </GlassTile>
      ))}
    </section>
  )
}
