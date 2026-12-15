import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const dist = resolve(root, 'storage/framework/libs/packages/support-elements/dist')

describe('native support element artifacts', () => {
  test('native build declares all five isolated custom elements', async () => {
    const manifest = await Bun.file(resolve(dist, 'custom-elements.json')).json()
    const declarations = manifest.modules.flatMap((module: { declarations?: unknown[] }) => module.declarations || [])
    const tags = declarations.map((item: { tagName: string }) => item.tagName).sort()
    expect(tags).toEqual(['hq-support-help-search', 'hq-support-launcher', 'hq-support-messenger', 'hq-support-ticket-form', 'hq-support-ticket-status'])
  })
  test('the emitted widget is self contained and omits browser credentials', async () => {
    const output = await Bun.file(resolve(root, 'public/widgets/bundle.js')).text()
    expect(output).not.toMatch(/from\s*["'](?:@stacksjs|stx)/)
    const source = await Bun.file(resolve(dist, 'hq-support-messenger.js')).text()
    expect(source).toMatch(/\bcredentials\s*:\s*["']omit["']/)
    expect(source).not.toMatch(/SUPPORTHQ_KEY|SUPPORTHQ_READ_KEY/)
  })
  test('browser module loads without installing a global runtime and exposes configurable APIs', async () => {
    const messengerModule = await import(resolve(dist, 'hq-support-messenger.js'))
    expect(messengerModule.Messenger.definition.shadowMode).toBe('open')
    expect(messengerModule.Messenger.definition.properties.sessionToken.attribute).toBe(false)
    expect(messengerModule.Messenger.definition.properties.sessionToken.reflect).toBe(false)
    expect(messengerModule.Messenger.definition.properties.theme.default).toBe('auto')
    expect(messengerModule.Messenger.definition.properties.brandName.default).toBe('hq.support')
    expect(messengerModule.Messenger.definition.properties.submitOnEnter.default).toBe(false)
    expect(messengerModule.Messenger.definition.properties.quickReplies.attribute).toBe(false)
    expect(typeof messengerModule.Messenger.prototype.boot).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.configure).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.toggle).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.setTheme).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.setLocale).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.setDraft).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.clearDraft).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.sendMessage).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.getState).toBe('function')
    expect(typeof messengerModule.Messenger.prototype.shutdown).toBe('function')

    const launcherModule = await import(resolve(dist, 'hq-support-launcher.js'))
    expect(launcherModule.Launcher.definition.shadowMode).toBe('open')
    expect(launcherModule.Launcher.definition.properties.variant.default).toBe('pill')
    expect(launcherModule.Launcher.definition.properties.size.default).toBe('md')
    expect(launcherModule.Launcher.definition.properties.theme.default).toBe('auto')
    expect(launcherModule.Launcher.definition.properties.maxBadge.default).toBe(99)
    expect(typeof launcherModule.Launcher.prototype.configure).toBe('function')
    expect(typeof launcherModule.Launcher.prototype.setUnread).toBe('function')
    expect(typeof launcherModule.Launcher.prototype.setTheme).toBe('function')
    expect(typeof launcherModule.Launcher.prototype.toggle).toBe('function')

    const searchModule = await import(resolve(dist, 'hq-support-help-search.js'))
    expect(searchModule.HelpSearch.definition.properties.sessionToken.attribute).toBe(false)
    expect(searchModule.HelpSearch.definition.properties.sessionToken.reflect).toBe(false)
    expect(searchModule.HelpSearch.definition.properties.liveSearch.default).toBe(false)
    expect(searchModule.HelpSearch.definition.properties.debounceMs.default).toBe(300)
    expect(typeof searchModule.HelpSearch.prototype.searchQuery).toBe('function')
    expect(typeof searchModule.HelpSearch.prototype.clear).toBe('function')
    expect(typeof searchModule.HelpSearch.prototype.configure).toBe('function')

    const statusModule = await import(resolve(dist, 'hq-support-ticket-status.js'))
    expect(statusModule.TicketStatus.definition.properties.sessionToken.attribute).toBe(false)
    expect(statusModule.TicketStatus.definition.properties.sessionToken.reflect).toBe(false)
    expect(statusModule.TicketStatus.definition.properties.autoLoad.default).toBe(false)
    expect(typeof statusModule.TicketStatus.prototype.setFilter).toBe('function')
    expect(typeof statusModule.TicketStatus.prototype.resetFilters).toBe('function')
    expect(typeof statusModule.TicketStatus.prototype.shutdown).toBe('function')
  })
  test('all five elements expose ::part() styling hooks and dark theme support', async () => {
    const checks: [string, string[]][] = [
      ['hq-support-messenger.js', ['part="panel"', 'part="header"', 'part="composer"', 'part="send-button"', 'data-theme="dark"']],
      ['hq-support-launcher.js', ['part="button"', 'part="icon"', 'part="label"', 'part="badge"', 'data-theme="dark"']],
      ['hq-support-help-search.js', ['part="container"', 'part="form"', 'part="input"', 'part="results"', 'data-theme="dark"']],
      ['hq-support-ticket-form.js', ['part="form"', 'part="submit-button"', 'part="notice"', 'data-theme="dark"']],
      ['hq-support-ticket-status.js', ['part="container"', 'part="status-badge"', 'part="notice"', 'data-theme="dark"']],
    ]
    for (const [file, tokens] of checks) {
      const source = await Bun.file(resolve(dist, file)).text()
      for (const token of tokens) expect(source, `${file} should include ${token}`).toContain(token)
    }
  })
  test('compiled ticket form only reads public scoped form definitions', async () => {
    const source = await Bun.file(resolve(dist, 'hq-support-ticket-form.js')).text()
    expect(source).toContain('/api/widget/projects/')
    expect(source).toContain('/ticket-types')
    expect(source).not.toContain('/ticket-configuration')
    const module = await import(resolve(dist, 'hq-support-ticket-form.js'))
    expect(module.TicketForm.definition.properties.sessionToken.attribute).toBe(false)
    expect(module.TicketForm.definition.properties.sessionToken.reflect).toBe(false)
    expect(typeof module.TicketForm.prototype.refresh).toBe('function')
    expect(typeof module.TicketForm.prototype.prefill).toBe('function')
    expect(typeof module.TicketForm.prototype.reset).toBe('function')
    expect(typeof module.TicketForm.prototype.validate).toBe('function')
    expect(typeof module.TicketForm.prototype.getValues).toBe('function')
    expect(typeof module.TicketForm.prototype.shutdown).toBe('function')
  })
  test('a standalone strict TypeScript host can use the full configurable elements and loader API', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'hq-support-widget-types-'))
    try {
      const messengerTypes = resolve(dist, 'hq-support-messenger.js')
      const launcherTypes = resolve(dist, 'hq-support-launcher.js')
      const searchTypes = resolve(dist, 'hq-support-help-search.js')
      const ticketTypes = resolve(dist, 'hq-support-ticket-form.js')
      const statusTypes = resolve(dist, 'hq-support-ticket-status.js')
      await Bun.write(resolve(directory, 'consumer.ts'), `
import type { Messenger } from ${JSON.stringify(messengerTypes)}
import type { Launcher } from ${JSON.stringify(launcherTypes)}
import type { HelpSearch } from ${JSON.stringify(searchTypes)}
import type { TicketForm } from ${JSON.stringify(ticketTypes)}
import type { TicketStatus } from ${JSON.stringify(statusTypes)}

const messenger: Messenger = document.createElement('hq-support-messenger')
messenger.configure({
  theme: 'dark',
  brandName: 'Acme Support',
  heading: 'Need a hand?',
  subtitle: 'We reply fast.',
  submitOnEnter: true,
  hideBranding: false,
  quickReplies: ['Billing', 'SSO'],
})
const boot: Promise<void> = messenger.boot({ url: 'https://hq.support', project: 'public-id', token: 'session', locale: 'ar', theme: 'auto' })
const update: Promise<void> = messenger.update({ token: 'new-session' })
const language: Promise<void> = messenger.update({ locale: 'de', theme: 'light' })
const track: Promise<{ id: string, accepted: boolean }> = messenger.track({ event: 'project.viewed', attributes: { section: 'settings' } })
const open: void = messenger.open()
const toggle: void = messenger.toggle()
const sendMessage: Promise<void> = messenger.sendMessage('Hello support')
messenger.setDraft('Draft text')
messenger.clearDraft()
messenger.setTheme('dark')
messenger.setLocale('en')
const snapshot = messenger.getState()
const openConversation: Promise<void> = messenger.openConversation('12')
const close: void = messenger.close()
const shutdown: void = messenger.shutdown()
// @ts-expect-error Customer tokens are strings.
messenger.boot({ token: 123 })
// @ts-expect-error Tracking requires an event name.
messenger.track({ attributes: {} })

const launcher: Launcher = document.createElement('hq-support-launcher')
launcher.configure({ variant: 'fab', size: 'lg', theme: 'dark', pulse: true, maxBadge: 99 })
launcher.setUnread(5)
launcher.setExpanded(true)
launcher.setTheme('light')
launcher.toggle()

const search: HelpSearch = document.createElement('hq-support-help-search')
search.configure({ liveSearch: true, debounceMs: 250, maxResults: 10, theme: 'auto' })
const resultsPromise = search.searchQuery('sessions')
search.clear()

const form: TicketForm = document.createElement('hq-support-ticket-form')
form.prefill({ subject: 'Webhook error', body: 'Details here' })
const validation = form.validate()
const values = form.getValues()
form.reset()
const refreshForm: Promise<void> = form.refresh()
const shutdownForm: void = form.shutdown()

const status: TicketStatus = document.createElement('hq-support-ticket-status')
const filtered: Promise<void> = status.setFilter({ scope: 'shared', status: 'open', query: 'billing' })
const resetFilters: Promise<void> = status.resetFilters()
status.setTheme('dark')
status.shutdown()

void [boot, update, language, track, open, toggle, sendMessage, snapshot, openConversation, close, shutdown, resultsPromise, validation, values, refreshForm, shutdownForm, filtered, resetFilters]
`)
      await Bun.write(resolve(directory, 'tsconfig.json'), JSON.stringify({ compilerOptions: { noEmit: true, strict: true, skipLibCheck: false, target: 'esnext', lib: ['esnext', 'dom'], module: 'esnext', moduleResolution: 'bundler', types: [] }, files: ['consumer.ts'] }))
      const compiler = Bun.spawn(['bun', 'x', '--bun', 'tsc', '-p', resolve(directory, 'tsconfig.json'), '--pretty', 'false'], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
      const output = await new Response(compiler.stdout).text() + await new Response(compiler.stderr).text()
      expect(await compiler.exited, output).toBe(0)
    }
    finally { await rm(directory, { recursive: true, force: true }) }
  }, 30000)
})
