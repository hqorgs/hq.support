// Signup spam reached a sibling HQ app: names like "Rekor 70.000 TL bonus!
// https://bit.ly/..." registered against victims' addresses, so the welcome
// email delivered the link. These pin the layers that stop it here.
import { describe, expect, it } from 'bun:test'
import { displayNameProblem } from '@stacksjs/auth/display-name'

const spamNames = [
  '💰Rekor 70.000 TL bonus! Ucretsiz hesabini ac ve parayi aninda katla! https://bit.ly/4gqgm1l 💰',
  'Free bonus at www.example-casino.ru',
  'claim example.ru/bonus',
]
const realNames = ['Ada Lovelace', 'J. R. R. Tolkien', 'Mary-Jane O\'Neil', 'Zoë Saldaña', 'Glenn Michael Torregosa']

describe('signup spam', () => {
  // register() runs this rule and answers 422 before the hash, the insert and
  // the user:registered welcome email, for POST /register and /api/register
  // alike. It is why this app carries no name check of its own.
  it('the installed framework refuses a link in a name and accepts real names', () => {
    for (const name of spamNames) expect(displayNameProblem(name)).toBe('link')
    for (const name of realNames) expect(displayNameProblem(name)).toBeNull()
  })

  // Plain `honeypot`, not strict: tests/fixtures register here without the fields.
  it('runs the honeypot middleware on POST /api/register', async () => {
    expect(await Bun.file('routes/api.ts').text()).toContain('route.post(\'/register\', \'Actions/Auth/RegisterAction\').middleware(\'honeypot\')')
  })

  it('sends the trap and timing fields from the signup page', async () => {
    const auth = await Bun.file('resources/functions/support/auth.ts').text()
    expect(auth).toContain('password_confirmation: password(), ...honeypot.fields()')
    const page = await Bun.file('resources/views/register.stx').text()
    expect(page).toContain('@input="auth.honeypot.set($event.target.value)"')
    expect(auth + page).not.toContain('framework/defaults/functions')
  })
})
