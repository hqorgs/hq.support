import type { AlertDestinations } from '@stacksjs/notifications'
import { alertDestinations, sendAlert, useEmail } from '@stacksjs/notifications'
import { rename, rm } from 'node:fs/promises'
import notification from '../../config/notification'

type Channel = 'email' | 'discord'
type State = 'alarm' | 'ok'

// Only channels that received an alarm should receive its recovery. A partial
// failure leaves the other channel pending for the next freshness check.
export async function reconcileAlerts(state: State, previous: Channel[], destinations: AlertDestinations, deliver = sendAlert) {
  const email = destinations.email.length > 0 && previous.includes('email') === (state === 'ok')
  const discord = !!destinations.discordWebhookUrl && previous.includes('discord') === (state === 'ok')
  const alerted = new Set(previous)
  if (email || discord) {
    const result = await deliver({
      state,
      source: 'HQ.support recovery',
      title: state === 'alarm' ? 'Backup verification failed' : 'Backup verification recovered',
      detail: state === 'alarm'
        ? 'HQ.support has no valid recovery receipt from the last 15 minutes. Check the capture service and off-host storage.'
        : 'HQ.support has a verified recovery point within 15 minutes again.',
      url: 'https://github.com/hqorgs/hq.support/blob/main/docs/deployment.md#production-recovery',
    }, {
      appName: 'HQ.support',
      destinations: {
        email: email ? destinations.email : [],
        ...(discord ? { discordWebhookUrl: destinations.discordWebhookUrl } : {}),
      },
    })
    const accepted = (channel: Channel) => {
      if (state === 'alarm') alerted.add(channel)
      else alerted.delete(channel)
    }
    if (email && result.mailed) accepted('email')
    if (discord && result.posted) accepted('discord')
  }
  const failed = state === 'ok'
    ? alerted.size > 0
    : (!destinations.email.length && !destinations.discordWebhookUrl)
      || (destinations.email.length > 0 && !alerted.has('email'))
      || (!!destinations.discordWebhookUrl && !alerted.has('discord'))
  return { alerted: [...alerted], failed }
}

if (import.meta.main) {
  const state = Bun.argv[2]
  const directory = process.env.STATE_DIRECTORY
  if (!directory || (state !== 'alarm' && state !== 'ok')) throw new Error('Use the recovery notification unit.')
  const path = `${directory}/alerted.json`
  const file = Bun.file(path)
  const previous = await file.exists() ? await file.json() : []
  if (!Array.isArray(previous) || previous.some(channel => channel !== 'email' && channel !== 'discord'))
    throw new Error('Invalid recovery notification state.')
  const result = await reconcileAlerts(state, previous, alertDestinations(notification.alerts), (alert, options) => sendAlert(alert, {
    ...options,
    async sendEmail(message) {
      if (process.env.MAIL_MAILER !== 'smtp') throw new Error('Recovery email requires SMTP.')
      const sent = await useEmail('smtp').send(message)
      if (sent.provider !== 'smtp') throw new Error('Unexpected recovery email transport.')
      return sent
    },
  }))
  if (result.alerted.length) {
    await Bun.write(`${path}.new`, JSON.stringify(result.alerted))
    await rename(`${path}.new`, path)
  }
  else if (previous.length) await rm(path)
  if (result.failed) process.exitCode = 1
}
