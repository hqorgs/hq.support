import { describe, expect, test } from 'bun:test'
import { configureBillingGateway, isCheckoutAvailable } from '../../app/Support/billing'
import { textProvider } from '../../app/Support/channel-providers'
import { insert } from '../../app/Support/database'
import { knowledgeText } from '../../app/Support/knowledge'
import { createAutomations } from '../../resources/functions/support/automations'
import { createSupportConsole } from '../../resources/functions/support/console'
import { createInboxReplay } from '../../resources/functions/support/inbox-replay'
import { messengerDate } from '../../resources/functions/support/messenger-locale'
import { createReports } from '../../resources/functions/support/reports'
import { createSavedReplyEditor, createSavedReplyList } from '../../resources/functions/support/saved-replies'
import { typedFields } from '../../resources/functions/support/ticket-fields'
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

  test('knowledgeText strips self-closing svg, math, and iframe tags without crashing', async () => {
    const output = await knowledgeText('<p>Hello</p><svg/><math/><iframe/><div>World</div><script>alert(1)</script>', 'html')
    expect(output).toContain('Hello')
    expect(output).toContain('World')
    expect(output).not.toContain('alert')
  })

  test('typedFields trims whitespace before numeric checks and validates enum options', () => {
    const fields = [
      { key: 'amount', label: 'Amount', type: 'number' as const, required: false, visibility: 'customer' as const },
      { key: 'tier', label: 'Tier', type: 'enum' as const, required: true, visibility: 'customer' as const, options: ['starter', 'growth'] },
    ]
    expect(typedFields(fields, { amount: '   ', tier: ' starter ' })).toEqual({ amount: null, tier: 'starter' })
    expect(() => typedFields(fields, { amount: '12', tier: 'invalid' })).toThrow('Tier needs a valid option.')
  })

  test('messengerDate and reports duration guard invalid values safely', () => {
    expect(messengerDate('en', '')).toBe('')
    expect(messengerDate('en', 'not-a-timestamp')).toBe('')
    expect(messengerDate('en', '2026-12-03T12:00:00Z')).not.toBe('')

    const reports = createReports()
    expect(reports.duration(null)).toBe('No data')
    expect(reports.duration(Number.NaN)).toBe('No data')
    expect(reports.duration(Number.POSITIVE_INFINITY)).toBe('No data')
    expect(reports.duration(500)).toContain('500')
    reports.workspace.destroy()
  })

  test('console clears selected project on 401 session expiration', async () => {
    const originalFetch = globalThis.fetch
    let authed = true
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === '/api/support/me') {
        return new Response(JSON.stringify({
          user: { id: 1, name: 'Chris', email: 'chris@stacksjs.com' },
          workspaces: [{ id: 10, name: 'Workspace A', plan: 'starter', role: 'owner' }],
          projects: [{ id: 1, public_id: 'proj_a', name: 'Project A', workspace_id: 10 }],
        }), { status: 200 })
      }
      if (!authed) return new Response(JSON.stringify({ error: { message: 'Session expired.' } }), { status: 401 })
      return new Response('{}', { status: 200 })
    }) as typeof fetch

    try {
      const consoleState = createSupportConsole()
      await consoleState.boot()
      expect(consoleState.ready()).toBe(true)
      expect(consoleState.project()).toBe('proj_a')

      authed = false
      await expect(consoleState.request('/api/support/projects/proj_a/reports')).rejects.toThrow('Session expired.')
      expect(consoleState.ready()).toBe(false)
      expect(consoleState.project()).toBe('')
      consoleState.destroy()
    }
    finally {
      globalThis.fetch = originalFetch
    }
  })

  test('inbox replay invokes revoked on unstructured 403 responses', async () => {
    let revokedCount = 0
    const replay = createInboxReplay(
      async () => new Response('Forbidden', { status: 403 }),
      async () => true,
      () => { revokedCount++ },
    )
    try {
      replay.start('proj_a')
      await new Promise(resolve => setTimeout(resolve, 25))
      expect(revokedCount).toBe(1)
    }
    finally {
      replay.stop()
    }
  })

  test('saved reply list deduplicates paginated items and editor clears busy if availability drops', async () => {
    let page = 0
    const list = createSavedReplyList(
      () => 'proj_a',
      () => true,
      async () => {
        page++
        if (page === 1) {
          return {
            replies: [
              { id: '1', name: 'First', body: 'Hello', revision: 1 },
              { id: '2', name: 'Second', body: 'World', revision: 1 },
            ],
            nextCursor: '2',
          }
        }
        return {
          replies: [
            { id: '2', name: 'Second', body: 'World', revision: 1 },
            { id: '3', name: 'Third', body: 'Again', revision: 1 },
          ],
          nextCursor: null,
        }
      },
    )
    await list.load(false)
    await list.load(true)
    expect(list.items().map(item => item.id)).toEqual(['1', '2', '3'])

    let available = true
    const editor = createSavedReplyEditor(
      () => 'proj_a',
      () => available,
      async () => {
        available = false
        return { reply: { id: '4', name: 'Draft', body: 'Body', revision: 1 } }
      },
    )
    editor.name.set('Draft')
    editor.body.set('Body')
    await editor.submit()
    expect(editor.busy()).toBe(false)
  })
})
