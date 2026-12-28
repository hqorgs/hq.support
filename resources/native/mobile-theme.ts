import type { DesktopScheme } from '@stacksjs/stx/native/desktop'
import { derived, state } from '@stacksjs/stx'
import { activeScheme, mobileAppearance, onAppearanceChange, selectedLook } from './desktop/appearance'
import { desktopScheme, onDesktopScheme } from './desktop-sync'

/**
 * The theme a phone screen draws with. Every tab calls this, so a theme or
 * appearance chosen on the Settings tab repaints the Inbox and Quotas tabs
 * at once, and the choice is the same one the Mac app saves.
 */
export function useMobileTheme() {
  const systemScheme = state<DesktopScheme>(desktopScheme())
  const look = state(selectedLook())
  const scheme = derived<DesktopScheme>(() => activeScheme(look().appearanceMode, systemScheme()))
  const ui = derived(() => mobileAppearance(scheme(), look()[scheme()]))

  /** Start following system and in-app changes. Returns the cleanup for onMount. */
  function follow(): () => void {
    const stopScheme = onDesktopScheme(next => systemScheme.set(next))
    const stopLook = onAppearanceChange(() => look.set(selectedLook()))
    return () => {
      stopScheme()
      stopLook()
    }
  }

  return { look, scheme, ui, follow, refreshLook: () => look.set(selectedLook()) }
}
