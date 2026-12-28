import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { themeOptions as catalogOptions } from '@stacksjs/stx/native/desktop'
import {
  activeScheme,
  chooseAppearanceMode,
  chooseTheme,
  defaultThemes,
  desktopTheme,
  lookFromMessage,
  mobileAppearance,
  onAppearanceChange,
  paletteFor,
  selectedLook,
  selectedTheme,
  selectAppearanceMode,
  selectTheme,
  themeMessageType,
  themeOptions,
  themeSwatches,
} from '../../resources/native/desktop/appearance'
import { useMobileTheme } from '../../resources/native/mobile-theme'

/**
 * The Craft host as appearance.ts reaches it (desktop-sync reads
 * `globalThis.craft` on every call), with its storage and window messages
 * kept where a test can read them.
 */
function stubHost(saved: Record<string, string> = {}) {
  const store: Record<string, string> = { ...saved }
  const posted: Array<Record<string, unknown>> = []
  ;(globalThis as Record<string, unknown>).craft = {
    storage: { getSync: (key: string) => store[key] ?? null, setSync: (key: string, value: string) => { store[key] = value } },
    desktop: { post: (message: Record<string, unknown>) => posted.push(message) },
  }
  return { store, posted }
}

describe('HQ.support appearance defaults (#127)', () => {
  it('opens on its own Rex pair, Coastal Linen and Petrol Lagoon', () => {
    expect(defaultThemes).toEqual({ light: 'coastal-linen', dark: 'petrol-lagoon' })
    expect(paletteFor('light', undefined).id).toBe('coastal-linen')
    expect(paletteFor('dark', undefined).id).toBe('petrol-lagoon')
  })

  it('offers exactly the stx catalog of 14 light and 27 dark themes, with no copy of its own', () => {
    expect(themeOptions('light')).toHaveLength(14)
    expect(themeOptions('dark')).toHaveLength(27)
    for (const scheme of ['light', 'dark'] as const)
      expect(themeOptions(scheme).map(o => o.value)).toEqual(catalogOptions(scheme).map(o => o.value))
  })

  it('marks the default first in each swatch group', () => {
    expect(themeSwatches('light').find(s => s.isDefault)?.id).toBe('coastal-linen')
    expect(themeSwatches('dark').find(s => s.isDefault)?.id).toBe('petrol-lagoon')
  })
})

describe('saved themes (#127)', () => {
  beforeEach(() => stubHost())
  afterEach(() => { delete (globalThis as Record<string, unknown>).craft })

  it('opens on the defaults and follows the system when nothing is saved', () => {
    expect(selectedLook()).toMatchObject({ light: 'coastal-linen', dark: 'petrol-lagoon', appearanceMode: 'system' })
  })

  it('keeps choices under the same keys the earlier releases wrote, so an upgrade keeps them', () => {
    // These keys are what stx 0.2.1077 stored. A relaunch on the new build must read them back.
    stubHost({
      'hqsupport.desktop.theme.light': 'merino-light',
      'hqsupport.desktop.theme.dark': 'moss-cathedral',
      'hqsupport.desktop.appearanceMode': 'dark',
    })
    expect(selectedLook()).toMatchObject({ light: 'merino-light', dark: 'moss-cathedral', appearanceMode: 'dark' })
  })

  it('remembers a choice per scheme and tells the other windows', () => {
    const host = stubHost()
    expect(selectTheme('dark', 'moss-cathedral')).toBe('moss-cathedral')
    expect(selectTheme('light', 'merino-light')).toBe('merino-light')
    expect(host.store).toMatchObject({ 'hqsupport.desktop.theme.dark': 'moss-cathedral', 'hqsupport.desktop.theme.light': 'merino-light' })
    expect(host.posted.map(m => [m.type, m.scheme, m.id])).toEqual([[themeMessageType, 'dark', 'moss-cathedral'], [themeMessageType, 'light', 'merino-light']])
    expect(themeMessageType).toBe('hqsupport:theme')
  })

  it('applies a choice another window sent and ignores other apps', () => {
    const host = stubHost()
    selectTheme('dark', 'static-noir')
    expect(lookFromMessage(host.posted[0]!)).toMatchObject({ dark: 'static-noir' })
    expect(lookFromMessage({ type: 'bughq:theme', scheme: 'dark', id: 'static-noir' })).toBeNull()
  })

  it('opens the default for a retired id without resetting the other scheme', () => {
    stubHost({ 'hqsupport.desktop.theme.dark': 'retired-theme', 'hqsupport.desktop.theme.light': 'merino-light' })
    expect(selectedLook()).toMatchObject({ light: 'merino-light', dark: 'petrol-lagoon' })
    expect(selectedTheme('dark')).toBe('petrol-lagoon')
  })

  it('refuses an id from the other scheme instead of drawing a light theme in dark mode', () => {
    const host = stubHost()
    expect(selectTheme('dark', 'coastal-linen')).toBe('petrol-lagoon')
    expect(host.store['hqsupport.desktop.theme.dark']).toBe('petrol-lagoon')
  })

  it('survives a host with no storage, falling back to the defaults', () => {
    ;(globalThis as Record<string, unknown>).craft = {}
    expect(() => selectTheme('dark', 'moss-cathedral')).not.toThrow()
    expect(selectedLook()).toMatchObject({ light: 'coastal-linen', dark: 'petrol-lagoon' })
  })
})

describe('system, light and dark (#127)', () => {
  afterEach(() => { delete (globalThis as Record<string, unknown>).craft })

  it('follows the system until Light or Dark is pinned', () => {
    expect(activeScheme('system', 'dark')).toBe('dark')
    expect(activeScheme('system', 'light')).toBe('light')
    expect(activeScheme('light', 'dark')).toBe('light')
    expect(activeScheme('dark', 'light')).toBe('dark')
  })

  it('repaints every phone tab when Settings changes the theme or the mode', () => {
    const host = stubHost()
    const heard: string[] = []
    const stop = onAppearanceChange(() => heard.push(selectedLook().dark))
    chooseTheme('dark', 'moss-cathedral')
    chooseAppearanceMode('dark')
    stop()
    chooseTheme('dark', 'static-noir')
    expect(heard).toEqual(['moss-cathedral', 'moss-cathedral'])
    expect(host.store['hqsupport.desktop.appearanceMode']).toBe('dark')
  })
})

/** WCAG 2 contrast of Display P3 colours, translucent ones laid over what is under them. */
type RGBA = [number, number, number, number]
function parse(color: string): RGBA {
  const p3 = color.match(/^color\(display-p3 ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/)
  if (p3)
    return [Number(p3[1]), Number(p3[2]), Number(p3[3]), p3[4] ? Number(p3[4]) : 1]
  const hex = color.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i)
  if (!hex)
    throw new Error(`unreadable colour ${color}`)
  const at = (i: number) => Number.parseInt(hex[1]!.slice(i, i + 2), 16) / 255
  return [at(0), at(2), at(4), hex[2] ? Number.parseInt(hex[2], 16) / 255 : 1]
}
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
// The luminance row of the Display P3 (D65) to XYZ matrix.
const luminance = ([r, g, b]: RGBA) => 0.2289746 * linear(r) + 0.6917385 * linear(g) + 0.0792869 * linear(b)
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map(i => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as RGBA
function contrast(fg: string, bg: RGBA): number {
  const [a, b] = [luminance(over(parse(fg), bg)), luminance(bg)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('legible in every theme (#127)', () => {
  // The faded caption and sidebar label colours stx derives miss 4.5:1 in
  // many palettes (stacksjs/stx#2368), so they are not held here yet. The
  // inbox draws its subjects, previews, selection, buttons and status with
  // the colours checked below.
  it('the Mac inbox, selection, reply button and status colours clear WCAG AA', () => {
    const misses: string[] = []
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme)) {
        const theme = desktopTheme(scheme, value)
        const palette = paletteFor(scheme, value)
        const canvas = parse(theme.canvas.backgroundColor)
        const pane = over(parse(theme.pane.backgroundColor), canvas)
        const pill = over(parse(theme.selection.backgroundColor), canvas)
        const primary = over(parse(theme.primary.backgroundColor), pane)
        const checks: Array<[string, number, number]> = [
          ['text on the pane', contrast(theme.text.color, pane), 4.5],
          ['secondary text on the pane', contrast(theme.secondary.color, pane), 4.5],
          ['text on the selection', contrast(theme.text.color, pill), 4.5],
          ['the send button label', contrast(theme.onPrimary.color, primary), 4.5],
          ['the unread dot', contrast(theme.accentSolid, pane), 3],
          ['danger', contrast(palette.danger, pane), 3],
          ['success', contrast(palette.success, pane), 3],
        ]
        for (const [what, ratio, floor] of checks) {
          if (ratio < floor)
            misses.push(`${value}: ${what} ${ratio.toFixed(2)}`)
        }
      }
    }
    expect(misses).toEqual([])
  })

  it('the phone draws every surface from the theme, and its text reads on it', () => {
    const misses: string[] = []
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme)) {
        const ui = mobileAppearance(scheme, value)
        expect(ui.id).toBe(value)
        const canvas = parse(ui.canvas.backgroundColor)
        const card = over(parse(ui.card.backgroundColor), canvas)
        const primary = over(parse(ui.primary.backgroundColor), card)
        const checks: Array<[string, number, number]> = [
          ['text on a card', contrast(ui.text.color, card), 4.5],
          ['secondary text on a card', contrast(ui.secondary.color, card), 4.5],
          ['button label', contrast(ui.onPrimary.color, primary), 4.5],
          ['the unread dot', contrast(ui.unreadDot.backgroundColor, card), 3],
        ]
        for (const [what, ratio, floor] of checks) {
          if (ratio < floor)
            misses.push(`${value}: ${what} ${ratio.toFixed(2)}`)
        }
      }
    }
    expect(misses).toEqual([])
  })
})

describe('phone tabs (#127)', () => {
  afterEach(() => { delete (globalThis as Record<string, unknown>).craft })

  it('repaints a tab when it comes back into view after another tab saved a theme', () => {
    const { store } = stubHost()
    let appear: (() => unknown) | undefined
    let stopped = false
    ;(globalThis as Record<string, any>).craft.navigation = {
      onAppear: (listener: () => unknown) => {
        appear = listener
        return () => { stopped = true }
      },
    }
    const inbox = useMobileTheme()
    const stop = inbox.follow()
    expect(inbox.look().appearanceMode).toBe('system')

    // The Settings tab is another bundle: it writes the shared storage, and no
    // in-process listener of this tab hears it. selectAppearanceMode and
    // selectTheme save without telling this bundle's listeners.
    selectAppearanceMode('dark')
    selectTheme('dark', 'abyssal-trench')
    expect(store).not.toEqual({})

    expect(inbox.look().appearanceMode).toBe('system')
    appear?.()
    expect(inbox.look().appearanceMode).toBe('dark')
    expect(inbox.scheme()).toBe('dark')
    expect(inbox.look().dark).toBe('abyssal-trench')
    stop()
    expect(stopped).toBe(true)
  })

  it('follows without a navigation host', () => {
    stubHost()
    const stop = useMobileTheme().follow()
    expect(() => stop()).not.toThrow()
  })
})
