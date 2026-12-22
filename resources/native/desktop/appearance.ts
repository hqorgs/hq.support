import type { DesktopScheme, DesktopSidebarIconMode } from '@stacksjs/stx/native/desktop'
import { createDesktopAppearance, sidebarIconColor } from '@stacksjs/stx/native/desktop'
import { notifyOtherWindows, readCraftStorage, writeCraftStorage } from '../desktop-sync'

export type Scheme = DesktopScheme

const appearance = createDesktopAppearance({
  storagePrefix: 'hqsupport',
  defaults: { light: 'coastal-linen', dark: 'petrol-lagoon' },
  readStorage: readCraftStorage,
  writeStorage: writeCraftStorage,
  notifyOtherWindows,
})

export const defaultThemes = appearance.defaults
export const paletteFor = appearance.paletteFor
export const themeOptions = appearance.themeOptions
export const selectedTheme = appearance.selectedTheme
export const selectTheme = appearance.selectTheme
export const desktopTheme = appearance.desktopTheme
export const desktopThemeCss = appearance.cssVariables

export const sidebarIconModeOptions = appearance.sidebarIconModeOptions
export const selectedSidebarIconMode = appearance.selectedSidebarIconMode
export const selectSidebarIconMode = appearance.selectSidebarIconMode
export const sidebarIconUri = appearance.sidebarIconUri

export const SIDEBAR_ICON_PATHS: Readonly<Record<string, string>> = {
  "channels": "M11 11.5a1.5 1.5 0 0 1 1.5-1.5h9.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-5.5l-3.5 2.5V18h-.5a1.5 1.5 0 0 1-1.5-1.5z M24 14.5h3.5a1.5 1.5 0 0 1 1.5 1.5v4.5a1.5 1.5 0 0 1-1.5 1.5H27v2l-3-2h-4.5",
  "inbox": "M11 18l3-7h12l3 7v5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 11 23z M11 18h5l1.5 2.5h5L24 18h5",
  "overview": "M12 10h6v5h-6z M22 10h6v5h-6z M12 19h6v5h-6z M22 19h6v5h-6z",
  "quotas": "M13 23a9 9 0 1 1 14 0 M20 11v1 M13 17h1 M26 17h1 M20 19l4-6 M21 19a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
}

export function sidebarIcon(
  id: string,
  scheme: DesktopScheme,
  themeId: string,
  mode?: DesktopSidebarIconMode,
  active = false,
): string {
  const path = SIDEBAR_ICON_PATHS[id]
  return path
    ? appearance.sidebarIconUri(path, scheme, themeId, { mode, active })
    : `bundle://sidebar/${id}.svg`
}

export function sidebarIconPath(id: string): string {
  return SIDEBAR_ICON_PATHS[id] ?? ''
}

export function sidebarIconStroke(
  scheme: DesktopScheme,
  themeId: string,
  mode?: DesktopSidebarIconMode,
): string {
  return sidebarIconColor(appearance.paletteFor(scheme, themeId), mode ?? appearance.selectedSidebarIconMode())
}

export function sidebarIconTile(scheme: DesktopScheme): string {
  return scheme === 'dark' ? '#282b30' : '#656970'
}
