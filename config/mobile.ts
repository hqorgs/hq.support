import type { MobileConfig } from '@stacksjs/types'
import process from 'node:process'

const envVars = typeof Bun !== 'undefined' ? Bun.env : process.env
const mobileUrl = (envVars.MOBILE_URL || '').trim() || 'https://hq.support'

const nativeScreens = {
  '/': 'Inbox',
  '/quotas': 'Quotas',
  '/settings': 'Settings',
} as const

const tabs = [
  { id: '/', title: 'Inbox', symbol: 'tray.full.fill' },
  { id: '/quotas', title: 'Quotas', symbol: 'gauge.with.dots.needle.67percent' },
  { id: '/settings', title: 'Settings', symbol: 'gearshape.fill' },
]

export default {
  ios: {
    appName: 'HQ.support',
    bundleId: envVars.IOS_BUNDLE_ID || 'support.hq.app',
    version: envVars.IOS_APP_VERSION || '1.0.0',
    buildNumber: envVars.IOS_BUILD_NUMBER || '1',
    deploymentTarget: '16.0',
    teamId: envVars.APPLE_TEAM_ID || '3JJRNQW6B7',
    testFlightGroups: ['Team'],
    renderer: 'native',
    nativeScreensDir: 'resources/native/mobile',
    nativeScreens,
    tabs,
    url: mobileUrl,
    appearance: 'system',
    darkMode: true,
    backgroundColor: '#f5f5f4',
    backgroundColorDark: '#0a0a0a',
    tintColor: '#126d60',
    appIcon: 'resources/desktop/icon.png',
    splash: {
      accent: '#126d60',
      size: 96,
      shape: 'rounded',
    },
    orientations: ['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right'],
    urlSchemes: ['hqsupport'],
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
    capabilities: {
      haptics: true,
      share: true,
      secureStorage: true,
      clipboard: true,
      deepLinks: true,
    },
  },
  android: {
    appName: 'HQ.support',
    packageName: envVars.ANDROID_PACKAGE_NAME || 'support.hq.app',
    version: envVars.ANDROID_APP_VERSION || '1.0.0',
    versionCode: Number(envVars.ANDROID_VERSION_CODE || '1') || 1,
    minSdk: 26,
    targetSdk: 35,
    renderer: 'native',
    nativeScreensDir: 'resources/native/mobile',
    nativeScreens,
    tabs,
    url: mobileUrl,
    appearance: 'system',
    darkMode: true,
    backgroundColor: '#f5f5f4',
    backgroundColorDark: '#0a0a0a',
    appIcon: 'resources/desktop/icon.png',
    splash: {
      accent: '#126d60',
      size: 96,
      shape: 'rounded',
    },
    urlSchemes: ['hqsupport'],
    capabilities: {
      haptics: true,
      share: true,
      secureStorage: true,
      clipboard: true,
      deepLinks: true,
    },
  },
} satisfies MobileConfig
