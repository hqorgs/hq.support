import { describe, expect, test } from 'bun:test'
import { configureBillingGateway, isCheckoutAvailable } from '../../app/Support/billing'
import { textProvider } from '../../app/Support/channel-providers'
import { insert } from '../../app/Support/database'
import { createAutomations } from '../../resources/functions/support/automations'
import { createSupportConsole } from '../../resources/functions/support/console'
import { createUsage } from '../../resources/functions/support/usage'

describe('support hardening regressions', () => {
  test('database insert rejects invalid table and column identifiers', async () => {
    await expect(insert('users', { name: 'bad' })).rejects.toThrow('Invalid support table')
    await expect(insert('support_projects; DROP TABLE support_projects', { name: 'bad' })).rejects.toThrow('Invalid support table')
    await expect(insert('support_projects', { 'name; DROP TABLE support_projects': 'bad' })).rejects.toThrow('Invalid support column')
  })

  test('discord channel probe rejects non-snowflake channelId before network requests', async () => {
    let called = false
    const provider = textProvider('discord')
    await expect(provider.probe(
      { id: 1, provider: 'discord' },
      { botToken: 'token', channelId: '../../admin' },
      {
        fetch: async () => {
          called = true
          return new Response('{}')
        },
      },
    )).rejects.toMatchObject({ status: 422, code: 'invalid_channel' })
    expect(called).toBe(false)
  })

  test('isCheckoutAvailable tracks configured payment gateway', () => {
    try {
      configureBillingGateway({
        checkout: async () => ({ id: 'cs_test', url: 'https://checkout.stripe.com/test' }),
        event: async () => ({ id: 'evt_test', type: 'noop', object: {} }),
      })
      expect(isCheckoutAvailable()).toBe(true)
    }
    finally {
      configureBillingGateway(undefined)
    }
  })

  test('console run tracks loading and pending busy signals independently', async () => {
    const consoleState = createSupportConsole()
    let releaseLoading!: () => void
    let releasePending!: () => void
    const loadingPromise = consoleState.run(
      () => new Promise<string>((resolve) => { releaseLoading = () => resolve('loaded') }),
      consoleState.loading,
    )
    const pendingPromise = consoleState.run(
      () => new Promise<string>((resolve) => { releasePending = () => resolve('saved') }),
      consoleState.pending,
    )
    expect(consoleState.loading()).toBe(true)
    expect(consoleState.pending()).toBe(true)

    releaseLoading()
    expect(await loadingPromise).toBe('loaded')
    expect(consoleState.loading()).toBe(false)
    expect(consoleState.pending()).toBe(true)

    releasePending()
    expect(await pendingPromise).toBe('saved')
    expect(consoleState.loading()).toBe(false)
    expect(consoleState.pending()).toBe(false)
    consoleState.destroy()
  })

  test('automations nodeDirty clears when discarding a new draft', () => {
    const automations = createAutomations()
    automations.select(null)
    expect(automations.editorOpen()).toBe(true)
    expect(automations.nodeDirty()).toBe(false)

    automations.text.set('Updated step text')
    expect(automations.nodeDirty()).toBe(true)

    automations.discard()
    expect(automations.editorOpen()).toBe(false)
    expect(automations.nodeDirty()).toBe(false)
    automations.workspace.destroy()
  })

  test('usage wallet checkout uses distinct idempotency keys across workspaces for the same amount', async () => {
    const originalFetch = globalThis.fetch
    const checkoutBodies: { url: string, body: Record<string, unknown> }[] = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === '/api/csrf-token') return new Response(JSON.stringify({ token: 'csrf-1' }), { status: 200 })
      if (url === '/api/support/me') {
        return new Response(JSON.stringify({
          user: { id: 1, name: 'Chris', email: 'chris@stacksjs.com' },
          workspaces: [
            { id: 10, name: 'Workspace A', plan: 'starter', role: 'owner' },
            { id: 20, name: 'Workspace B', plan: 'starter', role: 'owner' },
          ],
          projects: [
            { id: 1, public_id: 'proj_a', name: 'Project A', workspace_id: 10 },
            { id: 2, public_id: 'proj_b', name: 'Project B', workspace_id: 20 },
          ],
        }), { status: 200 })
      }
      if (url.endsWith('/billing')) {
        return new Response(JSON.stringify({
          workspace: { plan: 'starter', trialEndsAt: 0, overagesEnabled: false, spendingCapCents: 0 },
          limits: { conversations: 500, conversationCeiling: 500, ai: 100, storageBytes: 1000, seats: 5, projects: 2 },
          usage: { conversations: 0, ai: 0, storageBytes: 0 },
          checkoutAvailable: true,
        }), { status: 200 })
      }
      if (url.endsWith('/wallet/checkout')) {
        checkoutBodies.push({ url, body: JSON.parse(String(init?.body || '{}')) })
        return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/session' }), { status: 200 })
      }
      if (url.endsWith('/wallet')) {
        return new Response(JSON.stringify({
          balanceCents: 0,
          currency: 'usd',
          minimumTopupCents: 2000,
          checkoutAvailable: true,
          autoTopupEnabled: false,
          dailyLimitCents: 5000,
          monthlyLimitCents: 10000,
          spending: { dailyCents: 0, monthlyCents: 0, period: '2026-12' },
          entries: [],
        }), { status: 200 })
      }
      if (url.endsWith('/subscription')) {
        return new Response(JSON.stringify({
          deploymentMode: 'hosted',
          subscription: null,
          plans: {},
          checkoutAvailable: false,
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    try {
      const usage = createUsage()
      await usage.boot()
      usage.amount.set('25.00')
      await usage.checkout()
      expect(checkoutBodies).toHaveLength(1)
      expect(checkoutBodies[0]!.url).toBe('/api/support/workspaces/10/wallet/checkout')

      usage.workspace.project.set('proj_b')
      await usage.load()
      usage.amount.set('25.00')
      await usage.checkout()
      expect(checkoutBodies).toHaveLength(2)
      expect(checkoutBodies[1]!.url).toBe('/api/support/workspaces/20/wallet/checkout')
      expect(checkoutBodies[0]!.body.idempotencyKey).not.toBe(checkoutBodies[1]!.body.idempotencyKey)
      usage.workspace.destroy()
    }
    finally {
      globalThis.fetch = originalFetch
    }
  })
})
