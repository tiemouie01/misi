import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { Toaster as Sonner } from 'sonner'

import { useIsDarkTheme } from '#/lib/use-theme'

import type { CSSProperties } from 'react'
import type { ToasterProps } from 'sonner'

const Toaster = ({ ...props }: ToasterProps) => {
  const isDark = useIsDarkTheme()

  // Glass doesn't picture toasts passing over it.
  return (
    <div data-glass-skip="">
      <Sonner
        theme={isDark ? 'dark' : 'light'}
        position="top-center"
        offset={{ top: '5.5rem' }}
        mobileOffset={{ top: '5rem' }}
        closeButton
        className="toaster group"
        icons={{
          success: <CircleCheckIcon className="size-4" />,
          info: <InfoIcon className="size-4" />,
          warning: <TriangleAlertIcon className="size-4" />,
          error: <OctagonXIcon className="size-4" />,
          loading: <Loader2Icon className="size-4 animate-spin" />,
        }}
        style={
          {
            '--normal-bg': 'var(--card-solid)',
            '--normal-bg-hover': 'var(--pane-solid)',
            '--normal-text': 'var(--sea-ink)',
            '--normal-border': 'var(--frost-line)',
            '--normal-border-hover': 'var(--lagoon-deep)',
            '--border-radius': '1.375rem',
          } as CSSProperties
        }
        toastOptions={{
          // `!` because Sonner's own styles come later and are more specific.
          classNames: {
            toast:
              'group/toast font-sans! shadow-[inset_0_1px_0_var(--inset-glint),var(--card-lift)]!',
            title: 'text-sm font-semibold! text-sea-ink',
            description: 'text-sm text-sea-ink-soft!',
            error:
              'border-coral/45! bg-[color-mix(in_oklab,var(--coral)_16%,var(--card-solid))]!',
            closeButton:
              "border-(--line)! bg-(--card-solid)! shadow-sm hover:bg-(--pane-solid)! after:absolute after:-inset-3 after:content-['']",
            icon: 'text-lagoon-deep group-data-[type=error]/toast:text-coral-deep group-data-[type=success]/toast:text-palm group-data-[type=warning]/toast:text-sun',
          },
        }}
        {...props}
      />
    </div>
  )
}

export { Toaster }
