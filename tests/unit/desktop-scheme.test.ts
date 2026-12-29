import { afterEach, describe, expect, it } from 'bun:test'
import { desktopScheme, onDesktopScheme } from '../../resources/native/desktop-sync'

/**
 * Craft reports the scheme a window is drawn in on `craft.appearance`, and
 * keeps `craft.desktop.appearance` for the app-wide System, Light or Dark pin.
 */
function stubCraft(scheme: 'light' | 'dark') {
  const listeners = new Set<(next: string) => void>()
  const craft = {
    appearance: {
      colorScheme: () => scheme,
      onChange: (listener: (next: string) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    },
    desktop: { appearance: { get: async () => 'system', set: async (mode: string) => mode } },
  }
  ;(globalThis as Record<string, unknown>).craft = craft
  return {
    change(next: 'light' | 'dark') {
      scheme = next
      for (const listener of listeners) listener(next)
    },
    listening: () => listeners.size,
  }
}

describe('the scheme macOS draws HQ.support in (#127)', () => {
  afterEach(() => { delete (globalThis as Record<string, unknown>).craft })

  it('reads the scheme Craft is drawing in', () => {
    stubCraft('dark')
    expect(desktopScheme()).toBe('dark')
    stubCraft('light')
    expect(desktopScheme()).toBe('light')
  })

  it('hears each change, as when a Light pin is lifted back to System on a dark Mac', () => {
    const host = stubCraft('light')
    const heard: string[] = []
    const stop = onDesktopScheme(next => heard.push(next))
    host.change('dark')
    host.change('light')
    stop()
    host.change('dark')
    expect(heard).toEqual(['dark', 'light'])
    expect(host.listening()).toBe(0)
  })

  it('falls back to light and a no-op listener without a host', () => {
    expect(desktopScheme()).toBe('light')
    expect(() => onDesktopScheme(() => {})()).not.toThrow()
  })
})
