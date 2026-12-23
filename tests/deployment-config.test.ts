import { expect, test } from 'bun:test'
import { assertIsolatedOk, runIsolated } from '@stacksjs/testing'
import { supportRealtimeRedisUrl } from '../app/Support/realtime-config'
import { tsCloud } from '../config/cloud'

type DeploymentSharedPath = string | { path: string, target: string }

interface DeploymentProjection {
  project: { slug: string }, stateDir: string, cloud: { provider: string, attachTo?: string }, ssh?: { sudo: boolean, hostKey: string, hostCount: number },
  main: { domain: string, port: number, preStart: string[], sharedPaths: DeploymentSharedPath[], env: Record<string, string> },
  api: { domain: string, port: number, preStart: string[], sharedPaths: DeploymentSharedPath[], env: Record<string, string> },
  www: { redirect: string }, dns: { domain: string },
  mail: { domain: string, dmarc: { policy: string, reportTo: string }, mailboxes: { email: string, passwordPolicy: string }[], enabled: boolean, attachTo: string, exactMailboxes: boolean },
  database: { name: string, username: string }, sslDomains: string[],
  gateway: {
    domains: string[],
    routes: { to: string, path?: string, from?: string, redirect?: { to: string, status?: number, preservePath?: boolean } }[],
  },
}

test('deployed realtime reuses managed Redis settings or a dedicated Redis URL', () => {
  expect(supportRealtimeRedisUrl({ CACHE_DRIVER: 'redis' })).toBeUndefined()
  expect(supportRealtimeRedisUrl({ SUPPORT_REALTIME_DRIVER: 'redis', REDIS_HOST: '127.0.0.1' })).toBe('redis://127.0.0.1:6379/0')
  const url = 'rediss://cache.example.test:6380/2'
  expect(supportRealtimeRedisUrl({ SUPPORT_REALTIME_DRIVER: 'redis', REDIS_URL: url })).toBe(url)
  expect(supportRealtimeRedisUrl({ SUPPORT_REALTIME_REDIS_URL: url, REDIS_URL: 'redis://other.example.test' })).toBe(url)
  const encoded = supportRealtimeRedisUrl({ SUPPORT_REALTIME_DRIVER: 'redis', REDIS_HOST: '::1', REDIS_PORT: '6381', REDIS_DB: '3', REDIS_USERNAME: 'worker user', REDIS_PASSWORD: 'p@ss%word' })
  expect(encoded).toBe('redis://worker%20user:p%40ss%25word@[::1]:6381/3')
})

test('deployment targets isolate domains, ports, database ownership and release state', async () => {
  const siteMessengerProject = '9cdd1242-1272-4878-9c49-024aae67d541'
  const configurations: DeploymentProjection[] = []
  for (const target of ['production', 'staging', 'development']) {
    // Each Buddy invocation selects one environment in a fresh process.
    const result = await runIsolated('tests/fixtures/deployment-config.ts', { inheritEnv: false, env: { SUPPORT_DEPLOYMENT_TEST: target, APP_DOMAIN: 'hq.support', SUPPORT_SITE_MESSENGER_PROJECT_ID: siteMessengerProject }, envFile: false, preload: [] })
    assertIsolatedOk(result)
    const config = JSON.parse(result.stdout.trim()) as DeploymentProjection
    configurations.push(config)
    const main = config.main, api = config.api
    expect(config.cloud.provider).toBe(target === 'staging' ? 'hetzner' : 'ssh')
    expect(config.cloud.attachTo).toBe(target === 'staging' ? undefined : 'hq')
    expect(config.ssh).toEqual(target === 'staging' ? undefined : { sudo: true, hostKey: 'accept-new', hostCount: 1 })
    expect(main.domain).toBe(target === 'production' ? config.dns.domain : `${target === 'staging' ? 'staging' : 'dev'}.${config.dns.domain}`)
    expect(api.domain).toBe(`api.${main.domain}`)
    expect(main.env.HOST).toBe('127.0.0.1')
    expect(api.env.HOST).toBe('127.0.0.1')
    expect(main.env.APP_ENV).toBe(target)
    expect(api.env.APP_ENV).toBe(target)
    expect(main.env.SUPPORT_REALTIME_DRIVER).toBe('redis')
    expect(api.env.SUPPORT_REALTIME_DRIVER).toBe('redis')
    expect(main.env.DB_DATABASE).toBe(config.database.name)
    expect(api.env.DB_USERNAME).toBe(config.database.username)
    expect(main.env.PORT_API).toBe(String(api.port))
    expect(main.env.API_URL).toBe(`http://127.0.0.1:${api.port}`)
    expect(main.preStart[0]).toBe('bun install --frozen-lockfile')
    expect(api.preStart).toEqual(['bun install --frozen-lockfile'])
    expect(main.sharedPaths).toContain('storage/app')
    expect(api.sharedPaths).toContain('storage/app')
    expect(main.sharedPaths).toContainEqual({
      path: 'storage/hosted-libraries',
      target: `/var/www/${config.project.slug}-main/shared/storage/app/hosted-libraries`,
    })
    expect(api.sharedPaths.map(entry => typeof entry === 'string' ? entry : entry.path)).not.toContain('storage/hosted-libraries')
    expect(main.env.SUPPORT_SITE_MESSENGER_PROJECT_ID).toBeUndefined()
    expect(api.env.SUPPORT_SITE_MESSENGER_PROJECT_ID).toBe(target === 'production' ? siteMessengerProject : undefined)
    expect(config.sslDomains).toContain(main.domain)
    expect(config.www.redirect).toBe(`https://${main.domain}`)
    const helpDomain = `help.${main.domain}`
    const assetDomain = `cdn.${main.domain}`
    expect(config.sslDomains).toEqual(expect.arrayContaining([helpDomain, assetDomain]))
    expect(config.gateway.domains).toEqual(expect.arrayContaining([helpDomain, assetDomain]))
    expect(config.gateway.routes.filter(route => route.to === helpDomain)).toEqual([
      { to: helpDomain, redirect: { to: `https://${main.domain}/help`, preservePath: true } },
    ])
    expect(config.gateway.routes.filter(route => route.to === assetDomain)).toEqual([
      { to: assetDomain, path: '/support.js', from: `127.0.0.1:${main.port}` },
      { to: assetDomain, path: '/widgets', from: `127.0.0.1:${main.port}` },
    ])
    expect(config.mail.enabled).toBe(target === 'production')
    expect(config.mail.attachTo).toBe('stacks')
    expect(config.mail.exactMailboxes).toBe(true)
    expect(config.mail.mailboxes.map(box => box.email)).toEqual(target === 'production' ? ['hello', 'chris', 'glenn', 'support', 'billing', 'privacy', 'security', 'abuse', 'postmaster'] : [])
    if (target === 'production') {
      expect(config.mail.domain).toBe('hq.support')
      expect(config.mail.dmarc).toEqual({ policy: 'quarantine', reportTo: 'postmaster@hq.support' })
      expect(config.mail.mailboxes[0]?.passwordPolicy).toBe('managed')
      expect(config.mail.mailboxes.slice(1).every(box => box.passwordPolicy === 'initial-change')).toBe(true)
    }
  }
  for (const value of [
    (config: DeploymentProjection) => config.project.slug,
    (config: DeploymentProjection) => config.stateDir,
    (config: DeploymentProjection) => config.main.port,
    (config: DeploymentProjection) => config.api.port,
    (config: DeploymentProjection) => config.database.name,
    (config: DeploymentProjection) => config.database.username,
    (config: DeploymentProjection) => config.main.env.CACHE_PREFIX,
    (config: DeploymentProjection) => config.main.env.QUEUE_PREFIX,
  ]) expect(new Set(configurations.map(value)).size).toBe(3)
}, 30_000)

test('production checks the real homepage Messenger after Buddy deploys', async () => {
  const workflow = Bun.YAML.parse(await Bun.file(new URL('../.github/workflows/deploy.yml', import.meta.url)).text()) as {
    jobs: Record<string, { steps: { run?: string, env?: Record<string, string> }[] }>
  }
  const steps = workflow.jobs.production!.steps
  const verification = 'bun --no-env-file scripts/verify-hosted-site-messenger.ts https://hq.support'
  const deploy = steps.findIndex(step => step.run?.includes('./buddy deploy --prod --yes'))
  const hosted = steps.findIndex(step => step.run?.includes('https://api.hq.support/api/support/site-messenger'))
  const smoke = steps.findIndex(step => step.run === verification)
  expect(deploy).toBeGreaterThanOrEqual(0)
  expect(steps[deploy]?.env?.CLOUDFLARE_API_TOKEN).toBe('${{ secrets.CLOUDFLARE_API_TOKEN }}')
  // Only the deploy and the rollback, which both clear Cloudflare's copy of the pages.
  const rollback = steps.findIndex(step => step.run?.includes('deploy:rollback'))
  expect(steps.flatMap((step, index) => step.env?.CLOUDFLARE_API_TOKEN ? [index] : [])).toEqual([deploy, rollback])
  expect(steps[rollback]?.run).toMatch(/deploy:rollback[\s\S]+cdn:purge --all/)
  expect(tsCloud.infrastructure?.dns).toMatchObject({ provider: 'cloudflare', purgeOnDeploy: true })
  expect(steps[deploy]?.run).toMatch(/verify-production-mail\.ts preflight[\s\S]+buddy deploy --prod --yes/)
  const mail = steps.findIndex(step => step.run?.includes('verify-production-mail.ts readback'))
  expect(mail).toBeGreaterThan(deploy)
  expect(hosted).toBeGreaterThan(mail)
  expect(smoke).toBeGreaterThan(hosted)
  expect(steps[hosted]?.run).toContain('/widgets/$version/manifest.json')
  expect(steps[hosted]?.run).toContain('/widgets/custom-elements.json')
  expect(steps[hosted]?.run).toContain('for path in / /api/support/site-messenger /app; do')
  expect(steps[hosted]?.run).toContain('for host in hq.support cdn.hq.support; do')
  expect(steps[hosted]?.run).toContain('for asset in support.js manifest.json; do')
  expect(steps[hosted]?.run).toContain('https://$host/widgets/0.0.0-ffffffffffffffff/$asset')
  expect(steps[hosted]?.run).toContain('^cache-control:[[:space:]]*no-store[[:space:]]*$')
  expect(steps[hosted]?.run).toContain('^cf-cache-status:[[:space:]]*(BYPASS|DYNAMIC)[[:space:]]*$')
  expect(steps[smoke]?.env).toEqual({
    CHROME_PATH: '/usr/bin/google-chrome',
    SUPPORT_SITE_MESSENGER_PROJECT_ID: '${{ vars.SUPPORT_SITE_MESSENGER_PROJECT_ID }}',
  })
  expect(workflow.jobs.preview!.steps.some(step => step.run?.includes('verify-hosted-site-messenger.ts'))).toBe(false)
})
