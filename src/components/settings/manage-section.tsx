import { Link, linkOptions } from '@tanstack/react-router'
import { ChevronRight, Tags, Wallet } from 'lucide-react'
import { useId } from 'react'

import { GlassTile } from '#/components/app/home-glass'
import { beadClassName } from '#/components/settings/settings-section'
import { cn } from '#/lib/utils'

const PAGES = [
  {
    link: linkOptions({ to: '/app/categories' }),
    icon: Tags,
    label: 'Categories',
    hint: 'Add, edit and archive spending categories',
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
    hint: 'Expected income each cycle and its savings split',
  },
]

/** Links to the other settings pages, as tiles of dark-water glass. */
export function ManageSection() {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-1"
    >
      <h2
        id={titleId}
        className="font-display text-xl font-bold tracking-tight text-sea-ink sm:col-span-full"
      >
        Manage
      </h2>
      {PAGES.map(({ link, icon: Icon, label, hint }) => (
        <GlassTile key={label} className="relative rounded-[28px] p-0">
          <Link
            {...link}
            className="group flex flex-1 items-center gap-3 rounded-[inherit] p-4 no-underline -outline-offset-2 hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-lagoon focus-visible:outline-solid sm:p-5"
          >
            <span className={cn(beadClassName, 'bg-lagoon/25 text-white')}>
              <Icon className="size-[1.125rem]" />
            </span>
            <span className="min-w-0 flex-1 text-white">
              <span className="block font-bold">{label}</span>
              <span className="block text-[0.8rem] text-white/85">{hint}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-white/85 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </Link>
        </GlassTile>
      ))}
    </section>
  )
}
