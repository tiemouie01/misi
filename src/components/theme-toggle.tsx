import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react'

import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  palettes,
  setPalette,
  setThemePreference,
  usePalette,
  useThemePreference,
} from '#/lib/use-theme'
import { cn } from '#/lib/utils'

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const

function AppearanceControls({ className }: { className?: string }) {
  const preference = useThemePreference()
  const palette = usePalette()

  return (
    <div className={cn('@container space-y-4', className)}>
      <div>
        <p className="field-label mb-2">Colour theme</p>
        <div
          role="group"
          aria-label="Colour theme"
          className="grid grid-cols-3 gap-2 @xl:grid-cols-6"
        >
          {palettes.map(({ id, name }) => (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-pressed={palette === id}
              onClick={() => setPalette(id)}
              className="group h-auto min-w-0 flex-col gap-1.5 rounded-2xl px-0.5 pt-0.5 pb-1 text-xs aria-pressed:text-lagoon-deep"
            >
              <span
                aria-hidden
                data-theme={id}
                className="palette-swatch relative grid h-12 w-full place-items-center overflow-hidden rounded-[14px] transition-transform motion-safe:group-hover:-translate-y-0.5 group-aria-pressed:ring-2 group-aria-pressed:ring-(--water-light) group-aria-pressed:ring-offset-1 group-aria-pressed:ring-offset-(--water-deep)"
              >
                <svg
                  className="absolute inset-0 size-full"
                  viewBox="0 0 100 48"
                  preserveAspectRatio="none"
                >
                  <path
                    fill="var(--water-deep)"
                    opacity=".48"
                    d="M0 21C39 2 46 53 100 7V48H0Z"
                  />
                  <path
                    fill="var(--water-light)"
                    opacity=".52"
                    d="M0 42C40 56 57 3 100 20V48H0Z"
                  />
                  <path
                    fill="none"
                    stroke="var(--water-foam)"
                    strokeOpacity=".8"
                    d="M0 38C40 54 55 0 100 17"
                  />
                </svg>
                {id === palette && (
                  <span className="relative grid size-5 place-items-center rounded-full bg-white text-(--water-deep) shadow-sm">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </span>
              {name}
            </Button>
          ))}
        </div>
      </div>
      <div>
        <p className="field-label mb-2">Display mode</p>
        <ToggleGroup
          type="single"
          aria-label="Display mode"
          value={preference}
          onValueChange={(value) => {
            if (value === 'light' || value === 'system' || value === 'dark')
              setThemePreference(value)
          }}
          className="w-full"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className="flex-1 px-1 text-xs @max-[15rem]:[&_svg]:hidden"
            >
              <Icon />
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}

export function ThemeToggle({
  compact = false,
  className,
}: {
  compact?: boolean
  className?: string
}) {
  if (!compact) return <AppearanceControls className={className} />
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          title="Appearance"
          aria-label="Appearance"
          className={cn('bg-white/8 text-(--water-foam)', className)}
        >
          <Palette className="size-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Appearance"
        className="max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto p-5"
      >
        <PopoverTitle className="font-display mb-4 text-xl">
          Appearance
        </PopoverTitle>
        <AppearanceControls />
      </PopoverContent>
    </Popover>
  )
}
