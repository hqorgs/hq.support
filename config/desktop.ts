import type { DesktopConfig } from '@stacksjs/types'
import process from 'node:process'

const envVars = typeof Bun !== 'undefined' ? Bun.env : process.env

/**
 * HQ.support native desktop application (Craft + STX).
 *
 * - `macos`: Pure native Craft AppKit host (`resources/native/desktop/Main.stx`)
 *   for Mac App Store & TestFlight (`support.hq.app`).
 */
const config: DesktopConfig = {
  macos: {
    appName: 'HQ.support',
    bundleId: 'support.hq.app',
    teamId: envVars.APPLE_TEAM_ID || '3JJRNQW6B7',
    version: envVars.MACOS_APP_VERSION || '1.0.0',
    buildNumber: envVars.APPLE_BUILD_NUMBER || '1',
    minimumSystemVersion: '13.0',
    category: 'public.app-category.business',
    url: envVars.HQ_SUPPORT_URL || 'https://hq.support',
    nativeScreens: ['Main'],
    nativeScreensDir: 'resources/native/desktop',
    initialScreen: 'Main',
    urlSchemes: ['hqsupport'],
    window: { width: 1180, height: 760, minWidth: 840, minHeight: 540 },
    icon: 'resources/desktop/icon-macos.png',
    sandbox: true,
    privacy: {
      tracking: false,
      collectedDataTypes: [],
      accessedApiTypes: [
        {
          type: 'NSPrivacyAccessedAPICategoryUserDefaults',
          reasons: ['CA92.1'],
        },
      ],
    },
  },
}

export default config
