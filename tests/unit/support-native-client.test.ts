import { describe, expect, it } from 'bun:test'
import { fetchSupportDashboard, maskSupportKey, normalizeSupportHost, verifyAndSaveKey } from '../../resources/native/support-client'

describe('HQ.support native client', () => {
  it('normalizes hosts and masks keys', () => {
    expect(normalizeSupportHost('hq.support')).toBe('https://hq.support')
    expect(maskSupportKey('hqs_read_1234567890abcd')).toBe('hqs_read_1...abcd')
  })

  it('verifies API key and fetches conversations and usage', async () => {
    const fetcher = (async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/api/v1/usage'))
        return Response.json({ meters: [{ label: 'Conversations', used: 24, limit: 5000 }] })
      if (url.includes('/api/v1/projects/default/conversations')) {
        return Response.json([
          { id: 'c1', subject: 'Billing question', customer_name: 'Alice', status: 'open', channel: 'email' },
          { id: 'c2', subject: 'Password reset', customer_name: 'Bob', status: 'closed', channel: 'web' },
        ])
      }
      return new Response('Not found', { status: 404 })
    }) as typeof fetch

    const saved = await verifyAndSaveKey('https://hq.support', 'default', 'hqs_read_secret1234', 'Support', fetcher)
    const dash = await fetchSupportDashboard(saved.profile, fetcher)
    expect(dash.counts.open).toBe(1)
    expect(dash.counts.closed).toBe(1)
    expect(dash.conversations[0]?.subject).toBe('Billing question')
  })
})
