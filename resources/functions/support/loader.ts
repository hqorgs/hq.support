import supportLayoutCss from './loader-layout.css' with { type: 'text' }
import { messengerDirection, messengerLocale } from './messenger-locale'

export { supportLayoutCss }

export type SupportTheme = 'auto' | 'light' | 'dark'
export type SupportPosition = 'bottom-right' | 'bottom-left'
export type SupportLauncherVariant = 'pill' | 'fab' | 'compact'
export type SupportLauncherSize = 'sm' | 'md' | 'lg'

export interface SupportAppearanceOptions {
  accent?: string
  accentText?: string
  surface?: string
  secondarySurface?: string
  inputSurface?: string
  text?: string
  muted?: string
  highlight?: string
  border?: string
  controlBorder?: string
  focus?: string
  error?: string
  radius?: string
  shadow?: string
  fontFamily?: string
  width?: string
  controlHeight?: string
  panelPadding?: string
  zIndex?: number | string
}

export interface SupportLauncherOptions {
  label?: string
  variant?: SupportLauncherVariant
  size?: SupportLauncherSize
  accent?: string
  hideLabel?: boolean
  hideBadge?: boolean
  maxBadge?: number
  pulse?: boolean
  disabled?: boolean
  hidden?: boolean
}

export interface SupportTeamMember {
  name: string
  avatar?: string
  role?: string
}

export interface SupportCopyOptions {
  brandName?: string
  heading?: string
  subtitle?: string
  welcomeTitle?: string
  welcomeMessage?: string
  placeholder?: string
  sendLabel?: string
}

export interface SupportBehaviorOptions {
  autoOpen?: boolean
  closeOnEscape?: boolean
  submitOnEnter?: boolean
  hideBranding?: boolean
  showTimestamps?: boolean
  pollInterval?: number
  maxLength?: number
  quickReplies?: string[]
}

/** Hosted ESM entry. DOM access stays in this module, outside stx page scripts. */
export interface SupportBootOptions {
  endpoint?: string
  project: string
  sessionToken?: string
  locale?: string
  theme?: SupportTheme
  position?: SupportPosition
  nonce?: string
  mount?: HTMLElement
  inline?: boolean
  launcherLabel?: string
  externalLauncher?: HTMLElement
  resumeAnonymousSession?: boolean
  allowNewAnonymousSession?: boolean
  openImmediately?: boolean
  appearance?: SupportAppearanceOptions
  launcher?: SupportLauncherOptions
  copy?: SupportCopyOptions
  behavior?: SupportBehaviorOptions
  team?: SupportTeamMember[]
}

export interface SupportUpdateOptions {
  sessionToken?: string
  locale?: string
  theme?: SupportTheme
  position?: SupportPosition
  appearance?: SupportAppearanceOptions
  launcher?: SupportLauncherOptions
  copy?: SupportCopyOptions
  behavior?: SupportBehaviorOptions
  team?: SupportTeamMember[]
}

export interface SupportControllerOptions {
  container?: HTMLElement
  inline?: boolean
  position?: SupportPosition
  theme?: SupportTheme
  appearance?: SupportAppearanceOptions
}

export interface SupportStateSnapshot {
  booted: boolean
  opened: boolean
  connected: boolean
  pending: boolean
  conversationId: string
  locale: string
  theme: SupportTheme
  unread: number
  messageCount: number
  typing: boolean
}

interface MessengerElement extends HTMLElement {
  sessionToken: string
  opened: boolean
  readonly updateComplete: Promise<void>
  boot(options: { url: string, project: string, token?: string, locale?: string, theme?: SupportTheme }): Promise<void>
  update(options: { token?: string, locale?: string, theme?: SupportTheme }): Promise<void>
  configure(options: Record<string, unknown>): void
  setTheme(theme: SupportTheme): void
  open(): void
  close(): void
  toggle(): void
  openConversation(id: string): Promise<void>
  sendMessage(body: string): Promise<void>
  setDraft(value: string): void
  clearDraft(): void
  getState(): Omit<SupportStateSnapshot, 'booted'>
  track(event: { event: string, attributes?: Record<string, unknown> }): Promise<{ id: string, accepted: boolean }>
  shutdown(): void
}

interface LauncherElement extends HTMLElement {
  unread: number
  expanded: boolean
  setLocale(locale: string, label?: string): void
  setTheme(theme: SupportTheme): void
  configure(options: Record<string, unknown>): void
}

// Replaced by the artifact builder, relative to this hosted ESM entry.
declare const SUPPORT_ELEMENT_MODULE: string

let elementsLoadPromise: Promise<void> | undefined

/** Preload and register the isolated custom elements without creating any customer session. */
export function preloadSupportElements(): Promise<void> {
  if (!elementsLoadPromise) {
    const moduleUrl = new URL(SUPPORT_ELEMENT_MODULE, import.meta.url)
    elementsLoadPromise = import(moduleUrl.href)
      .then(() => customElements.whenDefined('hq-support-messenger').then(() => undefined))
      .catch((error) => {
        elementsLoadPromise = undefined
        throw error
      })
  }
  return elementsLoadPromise
}

const appearanceVarMap: Record<keyof SupportAppearanceOptions, string> = {
  accent: '--hq-support-accent',
  accentText: '--hq-support-accent-text',
  surface: '--hq-support-surface',
  secondarySurface: '--hq-support-secondary-surface',
  inputSurface: '--hq-support-input-surface',
  text: '--hq-support-text',
  muted: '--hq-support-muted',
  highlight: '--hq-support-highlight',
  border: '--hq-support-border',
  controlBorder: '--hq-support-control-border',
  focus: '--hq-support-focus',
  error: '--hq-support-error',
  radius: '--hq-support-radius',
  shadow: '--hq-support-shadow',
  fontFamily: '--hq-support-font-family',
  width: '--support-messenger-width',
  controlHeight: '--hq-support-control-height',
  panelPadding: '--hq-support-panel-padding',
  zIndex: '--hq-support-z-index',
}

function applyAppearanceVars(element: HTMLElement, appearance?: SupportAppearanceOptions): void {
  if (!appearance) return
  for (const [key, cssVar] of Object.entries(appearanceVarMap) as [keyof SupportAppearanceOptions, string][]) {
    const value = appearance[key]
    if (value === undefined || value === null || value === '') continue
    element.style.setProperty(cssVar, String(value))
  }
}

function normalizeTheme(theme?: SupportTheme): SupportTheme {
  return theme === 'light' || theme === 'dark' ? theme : 'auto'
}

/** Each controller owns its DOM, session and event subscriptions. */
export function createSupport(controllerOptions: SupportControllerOptions = {}) {
  const events = new EventTarget()
  let host: HTMLElement | undefined
  let messenger: MessengerElement | undefined
  let launcherButton: LauncherElement | undefined
  let updateLauncherLocale: ((locale: string) => void) | undefined
  let openMessenger: ((trigger?: HTMLElement) => void) | undefined
  let unreadCount = 0
  let closeOnEscape = true
  let generation = 0
  let cleanups: (() => void)[] = []

  function shutdown() {
    generation++
    for (const cleanup of cleanups) cleanup()
    cleanups = []
    messenger?.shutdown()
    host?.remove()
    messenger = undefined
    launcherButton = undefined
    updateLauncherLocale = undefined
    openMessenger = undefined
    host = undefined
    unreadCount = 0
  }

  function applyMessengerOptions(instance: MessengerElement, options: { theme?: SupportTheme, copy?: SupportCopyOptions, behavior?: SupportBehaviorOptions, team?: SupportTeamMember[] }) {
    const config: Record<string, unknown> = {}
    if (options.theme !== undefined) config.theme = normalizeTheme(options.theme)
    if (options.copy) Object.assign(config, options.copy)
    if (options.team !== undefined) config.team = options.team
    if (options.behavior) {
      const { autoOpen: _autoOpen, closeOnEscape: esc, ...rest } = options.behavior
      if (esc !== undefined) closeOnEscape = Boolean(esc)
      Object.assign(config, rest)
    }
    if (Object.keys(config).length > 0 && typeof instance.configure === 'function')
      instance.configure(config)
  }

  function applyLauncherOptions(button: LauncherElement | undefined, options: { theme?: SupportTheme, launcher?: SupportLauncherOptions }) {
    if (!button) return
    if (options.launcher?.hidden !== undefined) button.hidden = Boolean(options.launcher.hidden)
    const config: Record<string, unknown> = {}
    if (options.theme !== undefined) config.theme = normalizeTheme(options.theme)
    if (options.launcher) {
      const { hidden: _hidden, ...rest } = options.launcher
      Object.assign(config, rest)
    }
    if (Object.keys(config).length > 0 && typeof button.configure === 'function')
      button.configure(config)
  }

  async function boot(options: SupportBootOptions) {
    if (!options?.project?.trim()) throw new Error('A public project ID is required.')
    const locale = messengerLocale(options.locale)
    const theme = normalizeTheme(options.theme ?? controllerOptions.theme)
    const position = options.position ?? controllerOptions.position ?? 'bottom-right'
    const api = new URL(options.endpoint || new URL(import.meta.url).origin)
    if (!['http:', 'https:'].includes(api.protocol)) throw new Error('Support URL must use HTTP or HTTPS.')
    shutdown()
    closeOnEscape = options.behavior?.closeOnEscape ?? true
    const current = generation
    await preloadSupportElements()
    if (current !== generation) return
    if (!options.externalLauncher) {
      await customElements.whenDefined('hq-support-launcher')
      if (current !== generation) return
    }
    const mounted = document.createElement('div')
    mounted.setAttribute('data-hq-support', '')
    mounted.dir = messengerDirection(locale)
    if (position === 'bottom-left') mounted.setAttribute('data-position', 'bottom-left')
    if (options.inline ?? controllerOptions.inline ?? !!controllerOptions.container) mounted.setAttribute('data-inline', '')
    if (options.externalLauncher) mounted.setAttribute('data-external-launcher', '')
    applyAppearanceVars(mounted, controllerOptions.appearance)
    applyAppearanceVars(mounted, options.appearance)

    const root = mounted.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    if (options.nonce) style.nonce = options.nonce
    style.textContent = supportLayoutCss
    const backdrop = document.createElement('div')
    backdrop.className = 'backdrop'
    backdrop.setAttribute('aria-hidden', 'true')
    const panel = document.createElement('div')
    panel.className = 'panel'
    const instance = document.createElement('hq-support-messenger') as MessengerElement
    const button = options.externalLauncher ? undefined : document.createElement('hq-support-launcher') as LauncherElement
    applyMessengerOptions(instance, { theme, copy: options.copy, behavior: options.behavior, team: options.team })
    panel.append(instance)
    root.append(style, backdrop, panel)
    if (button) {
      const explicitLabel = options.launcher?.label ?? options.launcherLabel
      updateLauncherLocale = language => button.setLocale(language, explicitLabel)
      updateLauncherLocale(locale)
      applyLauncherOptions(button, { theme, launcher: options.launcher })
      root.append(button)
    }

    let opener: HTMLElement | undefined
    let focusRequest = 0
    const focusTarget = () => options.externalLauncher ?? button?.shadowRoot?.querySelector('button') ?? button
    openMessenger = (trigger = focusTarget()) => {
      opener = trigger
      const opening = ++focusRequest
      instance.open()
      void instance.updateComplete.then(() => {
        if (current === generation && opening === focusRequest && instance.opened)
          instance.shadowRoot?.querySelector<HTMLElement>('#support-close')?.focus({ preventScroll: true })
      })
    }
    const toggleFromLauncher = () => {
      if (instance.opened) instance.close()
      else openMessenger?.()
    }
    const unread = (event: Event) => {
      unreadCount = Number((event as CustomEvent).detail?.count || 0)
      if (button) button.unread = unreadCount
    }
    const show = () => {
      if (button) button.expanded = true
      // The close button needs a visible ancestor as soon as updateComplete
      // resolves. Background tabs may never run a requested animation frame.
      if (current !== generation || !instance.opened) return
      backdrop.setAttribute('data-open', '')
      panel.setAttribute('data-open', '')
    }
    const restoreFocus = () => {
      focusRequest++
      backdrop.removeAttribute('data-open')
      panel.removeAttribute('data-open')
      if (button) button.expanded = false
      if (opener) (opener.isConnected ? opener : focusTarget())?.focus({ preventScroll: true })
      opener = undefined
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !closeOnEscape || !opener) return
      event.stopPropagation()
      instance.close()
    }
    button?.addEventListener('opened', toggleFromLauncher)
    instance.addEventListener('unread', unread)
    instance.addEventListener('opened', show)
    instance.addEventListener('closed', restoreFocus)
    instance.addEventListener('keydown', onKey)
    cleanups.push(
      () => button?.removeEventListener('opened', toggleFromLauncher),
      () => instance.removeEventListener('unread', unread),
      () => instance.removeEventListener('opened', show),
      () => instance.removeEventListener('closed', restoreFocus),
      () => instance.removeEventListener('keydown', onKey),
    )
    for (const name of ['ready', 'opened', 'closed', 'unread', 'delivery', 'draft', 'csat-submitted', 'state-change', 'error']) {
      const forward = (event: Event) => events.dispatchEvent(new CustomEvent(name, { detail: (event as CustomEvent).detail }))
      instance.addEventListener(name, forward)
      cleanups.push(() => instance.removeEventListener(name, forward))
    }
    host = mounted
    messenger = instance
    launcherButton = button
    const parent = options.mount || controllerOptions.container || document.body
    parent.append(mounted)
    // Customer identity goes straight to the method. It is never serialized into markup.
    const connection = { url: api.href.replace(/\/$/, ''), project: options.project, locale, theme }
    const resume = options.resumeAnonymousSession && !options.sessionToken
    let saved: string | undefined
    const key = `hq-support:anonymous:${api.href}:${options.project}`
    if (resume) {
      try { saved = sessionStorage.getItem(key) ?? undefined } catch { /* Storage is optional. */ }
    }
    if (options.openImmediately && !saved) openMessenger?.(options.externalLauncher)
    try {
      if (!resume) {
        await instance.boot({ ...connection, token: options.sessionToken })
        if (current === generation && options.behavior?.autoOpen && !instance.opened) openMessenger?.()
        return
      }
      if (!saved && options.allowNewAnonymousSession === false)
        throw new Error('New guest conversations are unavailable.')
      try {
        await instance.boot({ ...connection, token: saved })
      }
      catch (error) {
        if (!saved || (error as { code?: string }).code !== 'invalid_session' || current !== generation) throw error
        try { sessionStorage.removeItem(key) } catch { /* Storage is optional. */ }
        if (options.allowNewAnonymousSession === false) throw error
        await instance.boot(connection)
      }
      if (current === generation && instance.sessionToken) {
        try { sessionStorage.setItem(key, instance.sessionToken) } catch { /* Storage is optional. */ }
      }
      if (current === generation && options.behavior?.autoOpen && !instance.opened) openMessenger?.()
    }
    catch (error) {
      if (current === generation) {
        const wasOpened = instance.opened
        shutdown()
        if (wasOpened) events.dispatchEvent(new CustomEvent('closed', { detail: {} }))
      }
      throw error
    }
  }

  function active() {
    if (!messenger) throw new Error('Boot support before using this method.')
    return messenger
  }
  function open(trigger?: HTMLElement) { active(); openMessenger?.(trigger) }
  function close() { active().close() }
  function toggle(trigger?: HTMLElement) {
    const instance = active()
    if (instance.opened) instance.close()
    else openMessenger?.(trigger)
  }
  function isOpen(): boolean { return Boolean(messenger?.opened) }
  function getUnread(): number { return unreadCount }
  function getState(): SupportStateSnapshot {
    if (!messenger) {
      return {
        booted: false,
        opened: false,
        connected: false,
        pending: false,
        conversationId: '',
        locale: 'en',
        theme: normalizeTheme(controllerOptions.theme),
        unread: 0,
        messageCount: 0,
        typing: false,
      }
    }
    return { booted: true, ...messenger.getState() }
  }
  function setTheme(theme: SupportTheme) {
    const instance = active()
    const normalized = normalizeTheme(theme)
    instance.setTheme(normalized)
    launcherButton?.setTheme(normalized)
  }
  async function setLocale(language: string) {
    await update({ locale: language })
  }
  function setAppearance(appearance: SupportAppearanceOptions) {
    active()
    if (host) applyAppearanceVars(host, appearance)
  }
  async function openConversation(conversationId: string) {
    await active().openConversation(conversationId)
  }
  async function sendMessage(body: string) {
    await active().sendMessage(body)
  }
  function setDraft(text: string) {
    active().setDraft(text)
  }
  function clearDraft() {
    active().clearDraft()
  }
  async function update(options: SupportUpdateOptions) {
    const instance = active()
    const locale = options.locale ? messengerLocale(options.locale) : undefined
    const theme = options.theme ? normalizeTheme(options.theme) : undefined
    if (options.position && host) {
      if (options.position === 'bottom-left') host.setAttribute('data-position', 'bottom-left')
      else host.removeAttribute('data-position')
    }
    if (options.appearance && host) applyAppearanceVars(host, options.appearance)
    applyMessengerOptions(instance, { theme, copy: options.copy, behavior: options.behavior, team: options.team })
    applyLauncherOptions(launcherButton, { theme, launcher: options.launcher })
    if (options.sessionToken !== undefined || locale !== undefined || theme !== undefined) {
      await instance.update({ token: options.sessionToken, locale, theme })
    }
    if (locale) {
      updateLauncherLocale?.(locale)
      if (host) host.dir = messengerDirection(locale)
    }
  }
  async function track(event: string, attributes?: Record<string, unknown>) {
    if (!event?.trim()) throw new Error('Tracking requires an event name.')
    return active().track({ event, attributes })
  }
  function on(name: string, listener: EventListener) {
    events.addEventListener(name, listener)
    return () => events.removeEventListener(name, listener)
  }
  function once(name: string, listener: EventListener) {
    events.addEventListener(name, listener, { once: true })
    return () => events.removeEventListener(name, listener)
  }
  function off(name: string, listener: EventListener) {
    events.removeEventListener(name, listener)
  }

  return {
    boot,
    open,
    close,
    toggle,
    isOpen,
    getUnread,
    getState,
    update,
    setTheme,
    setLocale,
    setAppearance,
    openConversation,
    sendMessage,
    setDraft,
    clearDraft,
    track,
    shutdown,
    on,
    once,
    off,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }
}

export const support = createSupport()
export default support
