import { env } from '@stacksjs/env'
import process from 'node:process'

const siteEnv: typeof env & { SUPPORT_SITE_MESSENGER_PROJECT_ID?: string } = env

/** Buddy can supply the ID through the decrypted environment or the API process. */
export function siteMessengerProjectId(): string {
  return (process.env.SUPPORT_SITE_MESSENGER_PROJECT_ID || siteEnv.SUPPORT_SITE_MESSENGER_PROJECT_ID || '').trim()
}
