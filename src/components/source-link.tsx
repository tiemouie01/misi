import { Button } from '#/components/ui/button'

const sourceUrl =
  import.meta.env.VITE_SOURCE_URL || 'https://github.com/tiemouie01/misi'

export function SourceLink() {
  return (
    <Button asChild variant="link" size="sm">
      <a href={sourceUrl}>Source code (AGPL v3)</a>
    </Button>
  )
}
