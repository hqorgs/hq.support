import { expect, test } from 'bun:test'
import { assertIsolatedOk, disposablePostgresUrl, runIsolated, withDisposableDatabase } from '@stacksjs/testing'
import auth from '../../config/auth'

for (const dialect of ['sqlite', 'postgres'] as const) {
  test.skipIf(dialect === 'postgres' && !disposablePostgresUrl())(`a forgotten password is reset from the mailed link on ${dialect}`, async () => {
    await withDisposableDatabase(dialect, async database => {
      const result = await runIsolated('tests/fixtures/password-reset.ts', { env: { ...database.env, APP_ENV: 'test', APP_URL: 'https://support.example.test', APP_KEY: 'base64:' + Buffer.alloc(32, 7).toString('base64'), STACKS_DEFAULT_ROUTES: 'none', STACKS_RATE_LIMIT_SCALE: '100', DB_QUERY_LOGGING_ENABLED: 'false', MAIL_MAILER: 'capture', QUEUE_DRIVER: 'sync' }, envFile: false, preload: [], timeoutMs: 120000 })
      assertIsolatedOk(result, 'PASS password reset')
    })
  }, 130000)
}

test('the pages, the mail queue and the administrator are in place', async () => {
  // SendPasswordResetEmailJob goes to `emails`; a worker that does not read it never sends the link.
  expect(await Bun.file('config/cloud.ts').text()).toMatch(/queue: '[^']*\bemails\b[^']*'/)
  expect(auth.passwordReset?.url).toStartWith('/password/reset/{token}')
  expect(await Bun.file('resources/views/password/reset/[token].stx').exists()).toBe(true)
  expect(await Bun.file('resources/views/login.stx').text()).toContain('href="/forgot-password"')
  expect(auth.admins).toContain('chris@stacksjs.com')
})
