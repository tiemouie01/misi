import { Palette } from 'lucide-react'

import { SettingsSection } from '#/components/settings/settings-section'
import { ThemeToggle } from '#/components/theme-toggle'

export function AppearanceSection() {
  return (
    <SettingsSection
      title="Appearance"
      icon={Palette}
      description="These choices are saved on this device."
    >
      <ThemeToggle className="w-full" />
    </SettingsSection>
  )
}
