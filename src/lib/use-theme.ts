import { useSyncExternalStore } from 'react'

export const palettes = [
  { id: 'lagoon', name: 'Lagoon' },
  { id: 'jade', name: 'Jade' },
  { id: 'sapphire', name: 'Sapphire' },
  { id: 'amethyst', name: 'Amethyst' },
  { id: 'rose', name: 'Rose gold' },
  { id: 'amber', name: 'Amber' },
] as const

export type PaletteId = (typeof palettes)[number]['id']
export type ThemePreference = 'light' | 'system' | 'dark'

const DEFAULT_PALETTE = palettes[0].id
const PALETTE_KEY = 'misi-palette'
const MODE_KEY = 'misi-theme'
const colorSchemeQuery = '(prefers-color-scheme: dark)'
const themeChangeEvent = 'misi-theme-change'

// Run before the stylesheet loads. The DOM doubles as the in-memory store
// so a blocked localStorage write never prevents a change on this page.
export const appearanceScript = `(function(){
  var root=document.documentElement, mode, palette;
  try {
    mode=localStorage.getItem('${MODE_KEY}');
    palette=localStorage.getItem('${PALETTE_KEY}');
    if(localStorage.getItem('misi-sidebar')==='collapsed')root.dataset.sidebar='collapsed';
  } catch(e){}
  root.dataset.theme=${JSON.stringify(palettes.map(({ id }) => id))}.includes(palette)?palette:'${DEFAULT_PALETTE}';
  root.dataset.mode=mode==='light'||mode==='dark'?mode:'system';
  root.classList.toggle('dark',root.dataset.mode==='system'?window.matchMedia('${colorSchemeQuery}').matches:mode==='dark');
})()`

function readThemePreference(): ThemePreference {
  const mode = document.documentElement.dataset.mode
  return mode === 'light' || mode === 'dark' ? mode : 'system'
}

function readPalette(): PaletteId {
  const id = document.documentElement.dataset.theme
  return palettes.find((palette) => palette.id === id)?.id ?? DEFAULT_PALETTE
}

function applyMode() {
  const mode = readThemePreference()
  document.documentElement.classList.toggle(
    'dark',
    mode === 'system'
      ? window.matchMedia(colorSchemeQuery).matches
      : mode === 'dark',
  )
}

function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // The preference still lasts until the next reload.
  }
  window.dispatchEvent(new Event(themeChangeEvent))
}

export function setThemePreference(mode: ThemePreference) {
  document.documentElement.dataset.mode = mode
  applyMode()
  save(MODE_KEY, mode === 'system' ? null : mode)
}

export function setPalette(id: PaletteId) {
  document.documentElement.dataset.theme = id
  save(PALETTE_KEY, id)
}

/** Mount once in the root so system and other-tab changes also reach pages
 * without a visible appearance picker. */
export function syncAppearance() {
  const root = document.documentElement
  const colorScheme = window.matchMedia(colorSchemeQuery)
  // The mobile browser surrounds the page with the same ink as its glass.
  function updateBrowserColour() {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )
    if (meta)
      meta.content = getComputedStyle(root)
        .getPropertyValue('--water-deep')
        .trim()
  }

  function onChange() {
    applyMode()
    window.dispatchEvent(new Event(themeChangeEvent))
  }

  function onStorage({ key, newValue, storageArea }: StorageEvent) {
    if (storageArea !== localStorage) return
    if (key !== MODE_KEY && key !== PALETTE_KEY && key !== null) return
    // A storage event with a null key means the entire store was cleared.
    if (key === PALETTE_KEY || key === null) {
      root.dataset.theme =
        palettes.find(({ id }) => id === newValue)?.id ?? DEFAULT_PALETTE
    }
    if (key === MODE_KEY || key === null) {
      root.dataset.mode =
        newValue === 'light' || newValue === 'dark' ? newValue : 'system'
    }
    onChange()
  }

  updateBrowserColour()
  window.addEventListener(themeChangeEvent, updateBrowserColour)
  colorScheme.addEventListener('change', onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(themeChangeEvent, updateBrowserColour)
    colorScheme.removeEventListener('change', onChange)
    window.removeEventListener('storage', onStorage)
  }
}

function subscribeToTheme(onStoreChange: () => void) {
  window.addEventListener(themeChangeEvent, onStoreChange)
  return () => window.removeEventListener(themeChangeEvent, onStoreChange)
}

export function usePalette() {
  return useSyncExternalStore(
    subscribeToTheme,
    readPalette,
    () => DEFAULT_PALETTE,
  )
}

export function useThemePreference() {
  return useSyncExternalStore(
    subscribeToTheme,
    readThemePreference,
    (): ThemePreference => 'system',
  )
}

export function useIsDarkTheme() {
  return useSyncExternalStore(
    subscribeToTheme,
    () => document.documentElement.classList.contains('dark'),
    () => false,
  )
}
