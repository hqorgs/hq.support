import type { DesktopScheme, DesktopThemeSwatch, RexDesktopPalette } from '@stacksjs/stx/native/desktop'
import { paletteFor, themeOptions, themeSwatches } from '@stacksjs/stx/native/desktop'

/**
 * The Rex theme catalog on the operator dashboard (hqorgs/hq.support#127),
 * following hqorgs/bughq#77 and hqorgs/loghq#68.
 *
 * stx ships 41 Rex palettes (14 light, 27 dark). Every HQ app offers the same
 * catalog and differs only in its default. HQ.support opens on the same pair
 * as its Mac and phone apps (resources/native/desktop/appearance.ts), and a
 * unit test keeps the two from drifting.
 *
 * Only the signed-in operator pages print this theme: the inbox, the console
 * pages and workspace settings. The customer Messenger, the public Help Center
 * and the marketing site keep their own branding.
 *
 * The choice lives in cookies, so the server themes the very first paint and
 * there is no flash: one cookie per scheme, plus the appearance mode.
 */
export const THEME_DEFAULTS = { light: 'coastal-linen', dark: 'petrol-lagoon' } as const

export const THEME_COOKIES: Record<DesktopScheme, string> = {
  light: 'hqsupport_theme_light',
  dark: 'hqsupport_theme_dark',
}

export const APPEARANCE_COOKIE = 'hqsupport_appearance'

export type WebAppearanceMode = 'system' | 'light' | 'dark'

export const APPEARANCE_MODES: ReadonlyArray<{ value: WebAppearanceMode, label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** One year, in seconds. The choice is a preference, not a session. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

type CookieMap = Record<string, string | undefined> | undefined

const KNOWN: Record<DesktopScheme, Set<string>> = {
  light: new Set(themeOptions('light').map(o => o.value)),
  dark: new Set(themeOptions('dark').map(o => o.value)),
}

/** True when `id` is a catalog theme for `scheme`. */
export function isThemeId(scheme: DesktopScheme, id: unknown): id is string {
  return typeof id === 'string' && KNOWN[scheme].has(id)
}

/** True when `mode` is one of the three appearance modes. */
export function isAppearanceMode(mode: unknown): mode is WebAppearanceMode {
  return mode === 'system' || mode === 'light' || mode === 'dark'
}

/** The theme ids to render, from a cookie map. Anything unknown is the default. */
export function resolveThemeIds(cookies: CookieMap): Record<DesktopScheme, string> {
  const light = cookies?.[THEME_COOKIES.light]
  const dark = cookies?.[THEME_COOKIES.dark]
  return {
    light: isThemeId('light', light) ? light : THEME_DEFAULTS.light,
    dark: isThemeId('dark', dark) ? dark : THEME_DEFAULTS.dark,
  }
}

/** The appearance mode, from a cookie map. Anything unknown follows the system. */
export function resolveAppearanceMode(cookies: CookieMap): WebAppearanceMode {
  const mode = cookies?.[APPEARANCE_COOKIE]
  return isAppearanceMode(mode) ? mode : 'system'
}

/**
 * A palette mapped onto the dashboard's tokens. The shared ones are the names
 * public/support.css already defines (buttons, forms, notices read them); the
 * `--op-*` ones are what public/inbox.css and public/console.css read.
 *
 * Text never sits on surfaceRaised or sidebarBackground: secondary text lands
 * at 4.49:1 on those in a few palettes, so panels use paneBackground, which
 * clears 4.5:1 in all 41. A selected row uses the palette's own selection
 * pair for all of its text. tests/unit/web-theme.test.ts holds every pair.
 */
export function themeTokens(p: RexDesktopPalette): Record<string, string> {
  return {
    'color-scheme': p.appearance,
    '--paper': p.terminalBackground,
    '--surface': p.paneBackground,
    '--surface-soft': p.surfaceSubtle,
    '--surface-stone': p.surfaceSubtle,
    '--ink': p.content,
    '--muted': p.contentSecondary,
    '--line': p.strokeSubtle,
    '--line-strong': p.stroke,
    '--accent': p.accentSolid,
    '--accent-bright': p.accent,
    '--accent-btn-top': p.accentSolid,
    '--accent-btn-bot': p.accentSolid,
    '--accent-hover': `color-mix(in oklab, ${p.accentSolid} 86%, ${p.content})`,
    '--accent-on': p.accentOnSolid,
    '--accent-ink': p.accent,
    '--accent-soft': p.accentContainer,
    '--accent-border': `color-mix(in oklab, ${p.accentSolid} 45%, ${p.strokeSubtle})`,
    '--dark-btn': p.content,
    '--dark-btn-hover': `color-mix(in oklab, ${p.content} 86%, ${p.terminalBackground})`,
    '--dark-btn-ink': p.terminalBackground,
    '--error-bg': p.dangerContainer,
    '--error-ink': p.danger,
    '--op-rail': p.sidebarBackground,
    '--op-hover': p.controlHover,
    '--op-pressed': p.controlPressed,
    '--op-selected': p.selectionBackgroundHex,
    '--op-selected-ink': p.selectionForegroundHex,
    '--op-focus': p.accent,
    '--op-danger': p.danger,
    '--op-note-bg': p.warningContainer,
    '--op-note-line': `color-mix(in oklab, ${p.warning} 35%, ${p.strokeSubtle})`,
    '--op-note-ink': p.warning,
    '--op-ok-bg': p.successContainer,
    '--op-ok-ink': p.success,
  }
}

function block(selector: string, tokens: Record<string, string>): string {
  const body = Object.entries(tokens).map(([k, v]) => `${k}: ${v};`).join(' ')
  return `${selector} { ${body} }`
}

/**
 * Written on `:root` and on `:root body`, so it also wins over the marketing
 * dark tokens public/support.css sets on `.site-body` (workspace settings
 * still uses the site layout). A fixed mode prints one scheme; System prints
 * both and lets the browser pick.
 */
const ROOT = ':root, :root body'

/** The stylesheet for one light/dark pair and appearance mode. */
export function themeCss(ids: Record<DesktopScheme, string>, mode: WebAppearanceMode = 'system'): string {
  const light = themeTokens(paletteFor('light', ids.light, THEME_DEFAULTS))
  const dark = themeTokens(paletteFor('dark', ids.dark, THEME_DEFAULTS))
  if (mode === 'light')
    return block(ROOT, light)
  if (mode === 'dark')
    return block(ROOT, dark)
  return [block(ROOT, light), `@media (prefers-color-scheme: dark) { ${block(ROOT, dark)} }`].join('\n')
}

/** The token overrides as a <style> tag, for an operator page to print with {!! !!}. */
export function themeStyleTag(cookies: CookieMap): string {
  return `<style data-hqsupport-theme>${themeCss(resolveThemeIds(cookies), resolveAppearanceMode(cookies))}</style>`
}

/** The browser bar colours for the light and dark schemes, for resources/partials/head.stx. */
export function themeBarColors(cookies: CookieMap): Record<DesktopScheme, string> {
  const ids = resolveThemeIds(cookies)
  const mode = resolveAppearanceMode(cookies)
  const light = paletteFor('light', ids.light, THEME_DEFAULTS).backgroundHex
  const dark = paletteFor('dark', ids.dark, THEME_DEFAULTS).backgroundHex
  if (mode === 'light')
    return { light, dark: light }
  if (mode === 'dark')
    return { light: dark, dark }
  return { light, dark }
}

export interface ThemeCard {
  id: string
  name: string
  scheme: DesktopScheme
  isDefault: boolean
  isOn: boolean
  /** Precomputed for the template, which should not branch inside attributes. */
  cls: string
  pressed: 'true' | 'false'
  /** Inline custom properties for the swatch: background, ink, accent, three ANSI hues. */
  style: string
}

/** The picker's cards for one scheme, the default first. */
export function themeCards(scheme: DesktopScheme, selected: string): ThemeCard[] {
  return themeSwatches(scheme, THEME_DEFAULTS).map((s: DesktopThemeSwatch) => ({
    id: s.id,
    name: s.name,
    scheme,
    isDefault: s.isDefault,
    isOn: s.id === selected,
    cls: s.id === selected ? 'theme-card is-on' : 'theme-card',
    pressed: s.id === selected ? 'true' : 'false',
    style: `--sw-bg: ${s.backgroundHex}; --sw-ink: ${s.foregroundHex}; --sw-accent: ${s.accentSolid}; --sw-a: ${s.ansi[1] ?? s.accentSolid}; --sw-b: ${s.ansi[2] ?? s.accentSolid}; --sw-c: ${s.ansi[4] ?? s.accentSolid};`,
  }))
}

export interface AppearanceModeCard {
  value: WebAppearanceMode
  label: string
  cls: string
  pressed: 'true' | 'false'
}

/** The System, Light and Dark buttons. */
export function appearanceModeCards(selected: WebAppearanceMode): AppearanceModeCard[] {
  return APPEARANCE_MODES.map(m => ({
    ...m,
    cls: m.value === selected ? 'appearance-mode is-on' : 'appearance-mode',
    pressed: m.value === selected ? 'true' : 'false',
  }))
}

function cookie(name: string, value: string, secure: boolean): string {
  return `${name}=${encodeURIComponent(value)}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax${secure ? '; secure' : ''}`
}

/** The Set-Cookie value that stores `id` for `scheme`. */
export function themeCookie(scheme: DesktopScheme, id: string, secure: boolean): string {
  return cookie(THEME_COOKIES[scheme], id, secure)
}

/** The Set-Cookie value that stores the appearance mode. */
export function appearanceCookie(mode: WebAppearanceMode, secure: boolean): string {
  return cookie(APPEARANCE_COOKIE, mode, secure)
}

/**
 * Did this POST come from one of our own pages? A plain form carries no CSRF
 * token, so the theme route checks where it came from instead: a browser sends
 * `Sec-Fetch-Site` and `Origin` on every form POST, and a page cannot forge
 * either. The Origin's host must be this app's: the configured APP_URL (with
 * or without `www.`), the host the browser asked for (`X-Forwarded-Host`, set
 * by the front server that proxies /api), or the request's own host.
 */
export function cameFromOwnPage(request: Request, appUrl: string): boolean {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none')
    return false
  const origin = request.headers.get('origin')
  if (!origin)
    return Boolean(site)
  let originHost: string
  try { originHost = new URL(origin).host }
  catch { return false }
  const own = new Set<string>()
  const add = (value: string | null | undefined) => {
    const host = String(value || '').split(',')[0]!.trim().toLowerCase()
    if (host)
      own.add(host)
  }
  try { add(new URL(request.url).host) }
  catch {}
  add(request.headers.get('host'))
  add(request.headers.get('x-forwarded-host'))
  const configured = String(appUrl || '').replace(/\/+$/, '')
  if (configured) {
    try {
      const url = new URL(/^https?:\/\//.test(configured) ? configured : `https://${configured}`)
      add(url.host)
      add(`www.${url.host}`)
    }
    catch {}
  }
  return own.has(originHost.toLowerCase())
}
