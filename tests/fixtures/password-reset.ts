import assert from 'node:assert/strict'
import { overridesReady } from '@stacksjs/config'
import { migrateAuthTables, runDatabaseMigration } from '@stacksjs/database'
import { CaptureEmailDriver } from '@stacksjs/email/drivers/capture'
import { route } from '@stacksjs/router'
import { injectGlobalAutoImports } from '@stacksjs/server'

await overridesReady
assert.equal((await migrateAuthTables()).success, true)
assert.equal((await runDatabaseMigration()).isOk, true)
assert.equal((await migrateAuthTables()).success, true)
await injectGlobalAutoImports()
await route.importRoutes()

const server = await route.serve({ port: 0, hostname: '127.0.0.1' })
const base = `http://127.0.0.1:${server.port}/api`
let cookie = '', csrf = ''

async function post(path: string, body: unknown) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'accept': 'application/json', 'content-type': 'application/json', cookie, 'x-csrf-token': csrf }, body: JSON.stringify(body) })
  return { status: response.status, data: await response.json() as any }
}

try {
  const bootstrap = await fetch(`${base}/csrf-token`)
  csrf = (await bootstrap.json() as { token: string }).token
  cookie = bootstrap.headers.get('set-cookie')!.split(';')[0]!
  const email = 'agent@password-reset.example.test', first = 'FirstPassword2026!', second = 'SecondPassword2026!'
  assert.equal((await post('/register', { name: 'Agent', email, password: first, password_confirmation: first })).status, 200)

  const known = await post('/password/forgot', { email })
  const unknown = await post('/password/forgot', { email: 'nobody@password-reset.example.test' })
  assert.equal(known.status, 200)
  assert.deepEqual(unknown, known, 'the answer never says whether an account exists')

  const mail = CaptureEmailDriver.all().filter(message => /reset/i.test(String(message.subject)))
  assert.equal(mail.length, 1, 'only the real account is mailed')
  const link = JSON.stringify(mail[0]).match(/https:\/\/support\.example\.test\/password\/reset\/([\w-]+)\?email=([\w.%@-]+)/)
  assert.ok(link, 'the email links to this app\'s reset page')
  const token = link[1]!
  assert.equal(decodeURIComponent(link[2]!), email)

  assert.equal((await post('/password/verify-token', { token: 'wrong', email })).status, 400)
  assert.equal((await post('/password/verify-token', { token, email })).status, 200)
  assert.equal((await post('/password/reset', { token, email, password: 'short', password_confirmation: 'short' })).status, 422)
  assert.equal((await post('/password/reset', { token, email, password: second, password_confirmation: second })).status, 200)
  assert.notEqual((await post('/login', { email, password: first })).status, 200, 'the old password stops working')
  assert.equal((await post('/login', { email, password: second })).status, 200)
  assert.equal((await post('/password/reset', { token, email, password: first, password_confirmation: first })).status, 400, 'a link works once')
  console.log('PASS password reset')
}
finally {
  await server.stop(true)
}
process.exit(0)
