import { describe, expect, it } from 'bun:test'
import {
  defaultThemes,
  desktopTheme,
  paletteFor,
  selectedTheme,
  selectTheme,
  themeOptions,
} from '../../resources/native/desktop/appearance'

describe('HQ.support desktop appearance', () => {
  it('exposes the full 41-theme Rex catalog with HQ.support coastal defaults', () => {
    expect(defaultThemes).toEqual({ light: 'coastal-linen', dark: 'petrol-lagoon' })
    expect(themeOptions('light').length).toBe(14)
    expect(themeOptions('dark').length).toBe(27)
    expect(paletteFor('light').id).toBe('coastal-linen')
    expect(paletteFor('dark').id).toBe('petrol-lagoon')
  })

  it('persists light and dark theme choices independently', () => {
    const store = new Map<string, string>()
    const prevCraft = (globalThis as Record<string, any>).craft
    const posted: Array<Record<string, unknown>> = []
    ;(globalThis as Record<string, any>).craft = {
      storage: {
        getSync: (key: string) => store.get(key) ?? null,
        setSync: (key: string, val: string) => { store.set(key, val) },
      },
      desktop: {
        post: (payload: Record<string, unknown>) => { posted.push(payload) },
      },
    }
    try {
      expect(selectedTheme('light')).toBe('coastal-linen')
      expect(selectedTheme('dark')).toBe('petrol-lagoon')
      selectTheme('dark', 'moss-cathedral')
      expect(selectedTheme('dark')).toBe('moss-cathedral')
      // stx sends the other appearance settings along with the theme.
      expect(posted[0]).toMatchObject({ type: 'hqsupport:theme', scheme: 'dark', id: 'moss-cathedral' })
      expect(desktopTheme('dark', 'moss-cathedral').pane.backgroundColor).toContain('color(display-p3')
    }
    finally {
      ;(globalThis as Record<string, any>).craft = prevCraft
    }
  })
})
