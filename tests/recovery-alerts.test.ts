import { expect, test } from 'bun:test'
import type { SendAlertDeps } from '@stacksjs/notifications'
import { sendAlert } from '@stacksjs/notifications'
import { reconcileAlerts } from '../cloud/recovery/notify'

const destinations = { email: ['ops@example.test'], discordWebhookUrl: 'https://example.test/fixture' }

test('recovery alerts retry only missing channels and quiet down after successful delivery', async () => {
  const attempts: string[] = []
  let refuse = true
  const deps: SendAlertDeps = {
    async sendEmail(message) {
      attempts.push('email')
      expect(message.to).toEqual(destinations.email)
      return { success: true, message: 'captured', provider: 'test' }
    },
    async postDiscord(message, webhook) {
      attempts.push('discord')
      expect(webhook).toBe(destinations.discordWebhookUrl)
      expect(message.content).toContain('HQ.support')
      return { success: !refuse, message: 'captured', provider: 'test' }
    },
  }
  const deliver: typeof sendAlert = (alert, options) => sendAlert(alert, { ...options, ...deps })
  const healthy = await reconcileAlerts('ok', [], destinations, deliver)
  expect(healthy).toEqual({ alerted: [], failed: false })
  expect(attempts).toEqual([])
  const partial = await reconcileAlerts('alarm', [], destinations, deliver)
  expect(partial).toEqual({ alerted: ['email'], failed: true })
  expect(attempts.sort()).toEqual(['discord', 'email'])
  attempts.length = 0
  refuse = false
  const alarm = await reconcileAlerts('alarm', partial.alerted, destinations, deliver)
  expect(alarm.failed).toBe(false)
  expect(attempts).toEqual(['discord'])
  expect(await reconcileAlerts('alarm', alarm.alerted, destinations, deliver)).toEqual(alarm)
  expect(attempts).toEqual(['discord'])
  attempts.length = 0
  refuse = true
  const recovering = await reconcileAlerts('ok', alarm.alerted, destinations, deliver)
  expect(recovering).toEqual({ alerted: ['discord'], failed: true })
  expect(attempts.sort()).toEqual(['discord', 'email'])
  attempts.length = 0
  refuse = false
  expect(await reconcileAlerts('ok', recovering.alerted, destinations, deliver)).toEqual(healthy)
  expect(attempts).toEqual(['discord'])
})

test('a missing alert destination fails closed and recovery only reaches notified channels', async () => {
  const calls: string[] = []
  const deliver: typeof sendAlert = async (alert, options) => {
    calls.push(alert.state!)
    expect(options?.destinations).toEqual({ email: destinations.email })
    return { mailed: true, posted: false, errors: [] }
  }
  expect(await reconcileAlerts('alarm', [], { email: [] }, deliver)).toEqual({ alerted: [], failed: true })
  expect(await reconcileAlerts('ok', ['email'], destinations, deliver)).toEqual({ alerted: [], failed: false })
  expect(calls).toEqual(['ok'])
})
