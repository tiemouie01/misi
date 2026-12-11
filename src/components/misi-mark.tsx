import { cn } from '#/lib/utils'

export interface MisiMarkProps extends React.SVGProps<SVGSVGElement> {
  strokeWidth?: number
}

/**
 * The Misi logomark: an "M" drawn as a flowing wave with a coin
 * floating above it. Renders in `currentColor` so it can sit on the
 * gradient tile, in the footer, or anywhere else.
 */
export function MisiMark({ strokeWidth = 3, ...props }: MisiMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      {...props}
    >
      <circle cx="16" cy="9" r="2.4" fill="currentColor" />
      <path
        d="M5 23.5 C7 14.5 12 14.5 14 18.5 C15 20.5 17 20.5 18 18.5 C20 14.5 25 14.5 27 23.5"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  )
}

/** The logomark on a bead of glass, for headers on the teal ground. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl border border-white/20 bg-white/14 text-sea-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] dark:border-lagoon-deep/20 dark:bg-lagoon-deep/12',
        className,
      )}
    >
      <MisiMark className="size-5" />
    </span>
  )
}
