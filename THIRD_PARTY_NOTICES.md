# Third-party notices

The AGPL applies to Misi's own work. Third-party code and assets retain
their respective licenses and attribution requirements.

- [Liquid Glass](src/components/liquid-glass/LICENSE) is copyright © 2026
  Bilal Abdullah Gürşen, MIT. Include the original notice with copies.
- [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) includes
  Feather artwork by Cole Bemis (MIT) and work by Lucide contributors (ISC).
- Convex uses Apache-2.0. PostHog JS includes Apache-2.0 and MIT material.
  React, TanStack and Better Auth packages include MIT-licensed code.

See [package.json](package.json) and [pnpm-lock.yaml](pnpm-lock.yaml) for the
dependency list and pinned versions. Production builds generate dependency
notices in `third-party-licenses.md` in the client and server output directories.
Retain applicable notices when redistributing builds. Check vendored code,
fonts, external packages and other assets separately when preparing a release.
