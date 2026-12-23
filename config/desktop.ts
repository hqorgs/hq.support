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
    buildNumber: envVars.APPLE_BUILD_NUMBER || '4',
    minimumSystemVersion: '13.0',
    category: 'public.app-category.business',
    url: envVars.HQ_SUPPORT_URL || 'https://hq.support',
    nativeScreens: ['Main', 'Settings'],
    nativeScreensDir: 'resources/native/desktop',
    initialScreen: 'Main',
    ...(envVars.DESKTOP_DISTRIBUTION === 'app-store' || envVars.MACOS_NATIVE_AGENT === '0'
      ? {}
      : {
          agent: {
            entry: 'app/Desktop/NativeAgent.ts',
            appRoutes: false,
            port: 47906,
          },
        }),
    urlSchemes: ['hqsupport'],
    updates: {
      feedUrl: 'https://hq.support/api/updates',
      publicKeys: {
        main: 'ed25519-public:MCowBQYDK2VwAyEAiDgIHDPZp-DWTANpphvTrWGpowRqMAT8iYlPD2HK7Xs',
      },
      channel: 'stable',
      disk: 'local',
      checkEveryHours: 12,
    },
    window: { width: 1220, height: 780, minWidth: 920, minHeight: 580, titlebarStyle: 'transparent', trafficLights: [16, 16] },
    icon: 'resources/desktop/icon-macos.png',
    assets: { sidebar: 'resources/desktop/sidebar', 'launch-lockup.png': 'resources/desktop/launch-lockup.png' },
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
