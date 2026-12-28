import { describe, expect, it } from 'bun:test'
import { paletteFor, themeOptions } from '@stacksjs/stx/native/desktop'
import { defaultThemes } from '../../resources/native/desktop/appearance'
import {
  APPEARANCE_COOKIE,
  appearanceCookie,
  appearanceModeCards,
  cameFromOwnPage,
  isThemeId,
  resolveAppearanceMode,
  resolveThemeIds,
  THEME_COOKIES,
  THEME_DEFAULTS,
  themeBarColors,
  themeCards,
  themeCookie,
  themeCss,
  themeStyleTag,
  themeTokens,
} from '../../app/Support/web-theme'

// The tokens public/support.css, public/inbox.css and public/console.css read.
// A palette that left one out would let the brand green show through.
const TOKENS = [
  'color-scheme',
  '--paper',
  '--surface',
  '--surface-soft',
  '--surface-stone',
  '--ink',
  '--muted',
  '--line',
  '--line-strong',
  '--accent',
  '--accent-bright',
  '--accent-btn-top',
  '--accent-btn-bot',
  '--accent-hover',
  '--accent-on',
  '--accent-ink',
  '--accent-soft',
  '--accent-border',
  '--dark-btn',
  '--dark-btn-hover',
  '--dark-btn-ink',
  '--error-bg',
  '--error-ink',
  '--op-rail',
  '--op-hover',
  '--op-pressed',
  '--op-selected',
  '--op-selected-ink',
  '--op-focus',
  '--op-danger',
  '--op-note-bg',
  '--op-note-line',
  '--op-note-ink',
  '--op-ok-bg',
  '--op-ok-ink',
]

describe('web Rex theme catalog (#127)', () => {
  it('opens on the same pair as the Mac and phone apps', () => {
    expect(THEME_DEFAULTS).toEqual({ light: defaultThemes.light, dark: defaultThemes.dark })
    expect(THEME_DEFAULTS).toEqual({ light: 'coastal-linen', dark: 'petrol-lagoon' })
  })

  it('offers the whole catalog, 14 light and 27 dark, default first', () => {
    const light = themeCards('light', THEME_DEFAULTS.light)
    const dark = themeCards('dark', THEME_DEFAULTS.dark)
    expect(light).toHaveLength(14)
    expect(dark).toHaveLength(27)
    expect(light[0]).toMatchObject({ id: 'coastal-linen', isDefault: true })
    expect(dark[0]).toMatchObject({ id: 'petrol-lagoon', isDefault: true })
  })

  it('maps every theme onto every token, with no empty values', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme)) {
        const tokens = themeTokens(paletteFor(scheme, value))
        expect(Object.keys(tokens).sort()).toEqual([...TOKENS].sort())
        for (const v of Object.values(tokens))
          expect(v.trim().length).toBeGreaterThan(0)
        expect(tokens['color-scheme']).toBe(scheme)
      }
    }
  })

  it('falls back to the defaults for missing or tampered cookies', () => {
    expect(resolveThemeIds(undefined)).toEqual(THEME_DEFAULTS)
    expect(resolveThemeIds({})).toEqual(THEME_DEFAULTS)
    expect(resolveThemeIds({
      [THEME_COOKIES.light]: '</style><script>',
      [THEME_COOKIES.dark]: 'coastal-linen', // a light id in the dark slot
    })).toEqual(THEME_DEFAULTS)
    expect(resolveAppearanceMode({ [APPEARANCE_COOKIE]: 'sepia' })).toBe('system')
    expect(resolveAppearanceMode(undefined)).toBe('system')
  })

  it('honours a valid choice per scheme and mode', () => {
    expect(resolveThemeIds({ [THEME_COOKIES.light]: 'buttercream-diner', [THEME_COOKIES.dark]: 'abyssal-trench' }))
      .toEqual({ light: 'buttercream-diner', dark: 'abyssal-trench' })
    expect(resolveAppearanceMode({ [APPEARANCE_COOKIE]: 'dark' })).toBe('dark')
  })

  it('only accepts catalog ids for the right scheme', () => {
    expect(isThemeId('light', 'coastal-linen')).toBe(true)
    expect(isThemeId('dark', 'coastal-linen')).toBe(false)
    expect(isThemeId('dark', 'petrol-lagoon')).toBe(true)
    expect(isThemeId('dark', undefined)).toBe(false)
  })

  it('prints both schemes for System and one scheme for a fixed mode', () => {
    const system = themeCss(THEME_DEFAULTS)
    expect(system).toContain(':root, :root body { color-scheme: light;')
    expect(system).toContain('@media (prefers-color-scheme: dark) { :root, :root body { color-scheme: dark;')
    expect(themeCss(THEME_DEFAULTS, 'dark')).not.toContain('color-scheme: light')
    expect(themeCss(THEME_DEFAULTS, 'light')).not.toContain('color-scheme: dark')
    expect(themeCss(THEME_DEFAULTS, 'light')).not.toContain('@media')
    // Nothing a cookie controls reaches the stylesheet unvalidated.
    expect(themeStyleTag({ [THEME_COOKIES.light]: '</style><script>alert(1)</script>' })).not.toContain('<script>')
  })

  it('colours the browser bar to match the mode', () => {
    const light = paletteFor('light', 'coastal-linen').backgroundHex
    const abyssal = paletteFor('dark', 'abyssal-trench').backgroundHex
    expect(themeBarColors({ [THEME_COOKIES.dark]: 'abyssal-trench' })).toEqual({ light, dark: abyssal })
    expect(themeBarColors({ [THEME_COOKIES.dark]: 'abyssal-trench', [APPEARANCE_COOKIE]: 'dark' })).toEqual({ light: abyssal, dark: abyssal })
  })

  it('marks the current choice and the default card', () => {
    const cards = themeCards('dark', 'abyssal-trench')
    expect(cards[0]).toMatchObject({ id: THEME_DEFAULTS.dark, isDefault: true, isOn: false, cls: 'theme-card', pressed: 'false' })
    expect(cards.filter(c => c.isOn).map(c => c.id)).toEqual(['abyssal-trench'])
    expect(appearanceModeCards('light').map(m => m.pressed)).toEqual(['false', 'true', 'false'])
  })

  it('stores each choice for a year, secure only over https', () => {
    expect(themeCookie('dark', 'abyssal-trench', false))
      .toBe('hqsupport_theme_dark=abyssal-trench; path=/; max-age=31536000; samesite=lax')
    expect(themeCookie('light', 'coastal-linen', true)).toEndWith('; secure')
    expect(appearanceCookie('dark', false)).toBe('hqsupport_appearance=dark; path=/; max-age=31536000; samesite=lax')
  })
})

describe('theme route origin check (#127)', () => {
  const post = (headers: Record<string, string>, url = 'http://127.0.0.1:3348/api/theme') => new Request(url, { method: 'POST', headers })

  it('accepts a form post from our own pages behind the front proxy', () => {
    expect(cameFromOwnPage(post({ 'origin': 'http://localhost:3340', 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'localhost:3340' }), 'hq-support.localhost')).toBe(true)
    expect(cameFromOwnPage(post({ 'origin': 'https://hq.support', 'sec-fetch-site': 'same-origin' }), 'https://hq.support')).toBe(true)
    expect(cameFromOwnPage(post({ 'origin': 'https://www.hq.support', 'sec-fetch-site': 'same-origin' }), 'hq.support')).toBe(true)
  })

  it('refuses another site, and requests that carry neither header', () => {
    expect(cameFromOwnPage(post({ 'origin': 'https://evil.example', 'sec-fetch-site': 'cross-site' }), 'hq.support')).toBe(false)
    expect(cameFromOwnPage(post({ 'origin': 'https://evil.example', 'x-forwarded-host': 'hq.support' }), 'hq.support')).toBe(false)
    expect(cameFromOwnPage(post({}), 'hq.support')).toBe(false)
  })
})

/** WCAG 2 contrast of Display P3 colours, as tests/unit/desktop-appearance.test.ts computes it. */
type RGBA = [number, number, number, number]
function parse(color: string): RGBA {
  const p3 = color.match(/^color\(display-p3 ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/)
  if (p3)
    return [Number(p3[1]), Number(p3[2]), Number(p3[3]), p3[4] ? Number(p3[4]) : 1]
  const hex = color.match(/^#([0-9a-f]{6})$/i)
  if (!hex)
    throw new Error(`unreadable colour ${color}`)
  const at = (i: number) => Number.parseInt(hex[1]!.slice(i, i + 2), 16) / 255
  return [at(0), at(2), at(4), 1]
}
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const luminance = ([r, g, b]: RGBA) => 0.2289746 * linear(r) + 0.6917385 * linear(g) + 0.0792869 * linear(b)
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map(i => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as RGBA
function contrast(fg: string, bg: string): number {
  const under = parse(bg)
  const [a, b] = [luminance(over(parse(fg), under)), luminance(under)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe('legible in every theme (#127)', () => {
  it('dashboard text, links, selection, buttons and notices clear WCAG AA', () => {
    // [text, background, minimum]: body text 4.5:1, the focus ring 3:1.
    const pairs: [string, string, number][] = [
      ['--ink', '--paper', 4.5],
      ['--ink', '--surface', 4.5],
      ['--ink', '--surface-soft', 4.5],
      ['--muted', '--paper', 4.5],
      ['--muted', '--surface', 4.5],
      ['--accent-ink', '--paper', 4.5],
      ['--accent-ink', '--surface', 4.5],
      ['--accent-ink', '--accent-soft', 4.5],
      ['--op-selected-ink', '--op-selected', 4.5],
      ['--accent-on', '--accent', 4.5],
      ['--error-ink', '--error-bg', 4.5],
      ['--op-note-ink', '--op-note-bg', 4.5],
      ['--op-ok-ink', '--op-ok-bg', 4.5],
      ['--op-focus', '--surface', 3],
    ]
    const misses: string[] = []
    for (const scheme of ['light', 'dark'] as const) {
      for (const { value } of themeOptions(scheme)) {
        const t = themeTokens(paletteFor(scheme, value))
        for (const [fg, bg, min] of pairs) {
          const ratio = contrast(t[fg]!, t[bg]!)
          if (ratio < min)
            misses.push(`${value} ${fg} on ${bg}: ${ratio.toFixed(2)}`)
        }
      }
    }
    expect(misses).toEqual([])
  })
})
