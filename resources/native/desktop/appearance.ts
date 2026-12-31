import type {
  DesktopAppearanceMode,
  DesktopLook,
  DesktopScheme,
  DesktopShortcutHintMode,
  DesktopSidebarIconMode,
  DesktopSidebarPosition,
} from '@stacksjs/stx/native/desktop'
import {
  createDesktopAppearance,
  sidebarIconColor,
  sidebarIconScreenStyle as stxSidebarIconScreenStyle,
  sidebarIconTile as stxSidebarIconTile,
} from '@stacksjs/stx/native/desktop'
import { notifyOtherWindows, readCraftStorage, writeCraftStorage } from '../desktop-sync'

export type Scheme = DesktopScheme

const BRAND_TINT_HEX = '#0284c7'
const DEFAULT_LIGHT_ID = 'coastal-linen'
const DEFAULT_DARK_ID = 'petrol-lagoon'

const appearance = createDesktopAppearance({
  storagePrefix: 'hqsupport',
  defaults: { light: DEFAULT_LIGHT_ID, dark: DEFAULT_DARK_ID },
  // Rex's flat surfaces: groups are a wash of ink with no outline, so cards
  // never need a colored edge to stand apart from the pane.
  surfaces: 'wash',
  readStorage: readCraftStorage,
  writeStorage: writeCraftStorage,
  notifyOtherWindows,
})

export const defaultThemes = appearance.defaults
export const paletteFor = appearance.paletteFor
export const themeOptions = appearance.themeOptions
export const themeSwatches = appearance.themeSwatches
export const selectedTheme = appearance.selectedTheme
export const selectTheme = appearance.selectTheme
export const desktopTheme = appearance.desktopTheme
export const desktopThemeCss = appearance.cssVariables

export const interfaceOptions = appearance.interfaceOptions
export const sidebarIconModeOptions = appearance.sidebarIconModeOptions
export const selectedSidebarIconMode = appearance.selectedSidebarIconMode
export const selectSidebarIconMode = appearance.selectSidebarIconMode
export const selectedAppearanceMode = appearance.selectedAppearanceMode
export const selectAppearanceMode = appearance.selectAppearanceMode
export const selectedExtendedPalette = appearance.selectedExtendedPalette
export const selectExtendedPalette = appearance.selectExtendedPalette
export const selectedShortcutHintMode = appearance.selectedShortcutHintMode
export const selectShortcutHintMode = appearance.selectShortcutHintMode
export const selectedTintWindow = appearance.selectedTintWindow
export const selectTintWindow = appearance.selectTintWindow
export const selectedCompactSidebar = appearance.selectedCompactSidebar
export const selectCompactSidebar = appearance.selectCompactSidebar
export const selectedSidebarPosition = appearance.selectedSidebarPosition
export const selectSidebarPosition = appearance.selectSidebarPosition
export const sidebarIconUri = appearance.sidebarIconUri
export const selectedLook = appearance.look
export const lookFromMessage = appearance.lookFromMessage
export const themeMessageType = appearance.messageType

export type {
  DesktopLook,
  DesktopAppearanceMode,
  DesktopShortcutHintMode,
  DesktopSidebarIconMode,
  DesktopSidebarPosition,
}

export const SIDEBAR_ICON_PATHS: Readonly<Record<string, string>> = {
  "channels": "M11 11.5a1.5 1.5 0 0 1 1.5-1.5h9.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-5.5l-3.5 2.5V18h-.5a1.5 1.5 0 0 1-1.5-1.5z M24 14.5h3.5a1.5 1.5 0 0 1 1.5 1.5v4.5a1.5 1.5 0 0 1-1.5 1.5H27v2l-3-2h-4.5",
  "inbox": "M11 18l3-7h12l3 7v5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 11 23z M11 18h5l1.5 2.5h5L24 18h5",
  "overview": "M12 10h6v5h-6z M22 10h6v5h-6z M12 19h6v5h-6z M22 19h6v5h-6z",
  "quotas": "M13 23a9 9 0 1 1 14 0 M20 11v1 M13 17h1 M26 17h1 M20 19l4-6 M21 19a1 1 0 1 1-2 0 1 1 0 1 1 2 0"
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

export function sidebarIconScreenStyle(
  scheme: DesktopScheme,
  themeId: string,
  mode?: DesktopSidebarIconMode,
  active = false,
): Record<string, unknown> {
  const resolvedMode = mode ?? appearance.selectedSidebarIconMode()
  const palette = appearance.paletteFor(scheme, themeId)
  const isDefault = palette.id === DEFAULT_LIGHT_ID || palette.id === DEFAULT_DARK_ID
  return stxSidebarIconScreenStyle(scheme, palette, {
    mode: resolvedMode,
    active,
    tintHex: resolvedMode === 'theme' && isDefault ? BRAND_TINT_HEX : undefined,
  })
}

/**
 * One flat tile behind each sidebar glyph: the screen's own colour with no
 * bezel, border or bevel, so the glyph gets the whole tile instead of an
 * 11px corner of a framed screen.
 */
export function sidebarIconTileStyle(
  scheme: DesktopScheme,
  themeId: string,
  mode?: DesktopSidebarIconMode,
  active = false,
): Record<string, unknown> {
  const screen = sidebarIconScreenStyle(scheme, themeId, mode, active)
  return { backgroundColor: screen.gradientVia ?? screen.gradientFrom }
}

export function sidebarIconStroke(
  scheme: DesktopScheme,
  themeId: string,
  mode?: DesktopSidebarIconMode,
  _active = false,
): string {
  const resolvedMode = mode ?? appearance.selectedSidebarIconMode()
  if (resolvedMode === 'rex-green')
    return '#a3efa1'
  if (resolvedMode === 'monochrome')
    return '#f1f5f9'
  const palette = appearance.paletteFor(scheme, themeId)
  if (palette.id === DEFAULT_LIGHT_ID || palette.id === DEFAULT_DARK_ID)
    return '#ffffff'
  return sidebarIconColor(palette, resolvedMode)
}

export function sidebarIconTile(scheme: DesktopScheme, themeId?: string): string {
  const resolvedMode = appearance.selectedSidebarIconMode()
  if (resolvedMode === 'rex-green' || resolvedMode === 'monochrome')
    return '#3b3e45'
  const palette = themeId ? appearance.paletteFor(scheme, themeId) : undefined
  if (palette && (palette.id === DEFAULT_LIGHT_ID || palette.id === DEFAULT_DARK_ID))
    return BRAND_TINT_HEX
  return stxSidebarIconTile(scheme, palette)
}

/**
 * The scheme a window should draw: the saved Light or Dark choice when the
 * user pinned one in Settings, otherwise what the system reports.
 */
export function activeScheme(mode: DesktopAppearanceMode, system: DesktopScheme): DesktopScheme {
  return mode === 'light' || mode === 'dark' ? mode : system
}

const appearanceListeners = new Set<() => void>()

/**
 * Listen for theme or appearance changes made in this process. The mobile
 * screens share one JavaScript context, so a choice made on the Settings tab
 * reaches the Inbox tab through here rather than through a window message.
 */
export function onAppearanceChange(listener: () => void): () => void {
  appearanceListeners.add(listener)
  return () => appearanceListeners.delete(listener)
}

function emitAppearanceChange(): void {
  for (const listener of appearanceListeners) {
    try {
      listener()
    }
    catch {}
  }
}

/** Save a theme for one scheme and tell every open screen. */
export function chooseTheme(scheme: DesktopScheme, id: string): string {
  const saved = appearance.selectTheme(scheme, id)
  emitAppearanceChange()
  return saved
}

/** Save System, Light or Dark and tell every open screen. */
export function chooseAppearanceMode(mode: DesktopAppearanceMode): DesktopAppearanceMode {
  const saved = appearance.selectAppearanceMode(mode)
  emitAppearanceChange()
  return saved
}

/**
 * The phone's surfaces, taken from the same Rex theme as the Mac app. Every
 * colour a mobile screen draws comes from here, so a theme picked on either
 * device looks the same on both.
 */
export function mobileAppearance(scheme: DesktopScheme, id?: string | null) {
  const rex = appearance.desktopTheme(scheme, id ?? appearance.selectedTheme(scheme))
  return {
    id: rex.id,
    name: rex.name,
    scheme,
    canvas: { backgroundColor: rex.terminalBackground },
    // The pane colour rather than the raised one: secondary text on the raised
    // surface falls just under 4.5:1 in a few dark palettes.
    header: { backgroundColor: rex.paneBackground, borderColor: rex.strokeSubtle },
    card: { backgroundColor: rex.paneBackground, borderColor: rex.strokeSubtle },
    field: { backgroundColor: rex.surfaceSubtle, borderColor: rex.strokeSubtle, color: rex.content },
    chip: { backgroundColor: rex.surfaceSubtle, borderColor: rex.strokeSubtle },
    chipActive: { backgroundColor: rex.accentSolid, borderColor: rex.accentSolid },
    selected: { backgroundColor: rex.selected.backgroundColor },
    primary: { backgroundColor: rex.accentSolid },
    onPrimary: { color: rex.accentOnSolid },
    text: { color: rex.content },
    secondary: { color: rex.contentSecondary },
    accentText: { color: rex.link.color },
    line: { borderColor: rex.strokeSubtle },
    notice: { backgroundColor: rex.successTint.backgroundColor, borderColor: rex.successTint.borderColor },
    noticeText: { color: rex.good.color },
    error: { backgroundColor: rex.dangerTint.backgroundColor, borderColor: rex.dangerTint.borderColor },
    errorText: { color: rex.alert.color },
    unreadDot: { backgroundColor: rex.accentSolid },
  }
}

export type MobileAppearance = ReturnType<typeof mobileAppearance>

