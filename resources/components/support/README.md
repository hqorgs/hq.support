# HQ.support browser elements

The five standalone custom elements are authored in stx and compiled with the
native `buddy build:web-components` pipeline. Their internal styles live in
isolated open shadow roots. The application pages use ts-css utilities.

## npm distribution

Pin a published `@stacksjs/support-elements` alpha version in your app.
Each candidate passes CI for its source commit and a clean consumer install
before publication. The package contains the five elements, their declarations,
custom-elements metadata, per-element CSS and the native SSR entry. The hosted
controller below is a separate artifact built from the same native bundle.

After publication, a browser bundler can load one element explicitly:

```ts
import '@stacksjs/support-elements/hq-support-messenger.js'
import type { Messenger } from '@stacksjs/support-elements'

const messenger = document.createElement('hq-support-messenger') as Messenger
messenger.configure({
  theme: 'auto',
  brandName: 'Acme Support',
  heading: 'How can we help?',
  submitOnEnter: true,
  quickReplies: ['Billing question', 'SSO setup'],
})
document.body.append(messenger)
await messenger.boot({
  url: 'https://api.hq.support',
  project: 'PUBLIC_PROJECT_ID',
  token: customerSessionToken,
})
messenger.open()
```

Importing the root module registers all five elements. Each element includes its
shadow styles; consumers do not need a global stylesheet. Use the explicit
`/ssr` entry for server rendering. The package contains no enterprise modules,
server integration keys or account-provisioning behavior.

Run `bun scripts/build-support-elements.ts` before serving or deploying the app.
It emits a content-addressed version under `public/widgets/<app-version>-<hash>/`,
plus the stable ESM entry `public/support.js` and a publication manifest at
`public/widgets/manifest.json`. Rebuilding a version may not alter its bytes.
The manifest records SHA-256, SHA-384 integrity, raw size and gzip size for each
file. These are publication checksums; browser dynamic imports do not enforce
Subresource Integrity automatically. Load the hosted entry or install the generated library. A remote module
URL requires `Access-Control-Allow-Origin: *` on the public asset response;
customer API CORS separately requires an exact origin allowed by the project.

## Hosted loader

Import the ESM entry in your own external module, then await `boot` before commands:

```ts
import support, { createSupport } from 'https://hq.support/support.js'

await support.boot({
  project: 'PUBLIC_PROJECT_ID',
  sessionToken: customerSessionToken,
  locale: 'en', // 'en' | 'de' | 'ar'
  theme: 'auto', // 'auto' | 'light' | 'dark'
  position: 'bottom-right', // 'bottom-right' | 'bottom-left'
  appearance: {
    accent: '#126d60',
    radius: '20px',
    fontFamily: 'Geist, system-ui, sans-serif',
  },
  launcher: {
    label: 'Ask support',
    variant: 'pill', // 'pill' | 'fab' | 'compact'
    size: 'md', // 'sm' | 'md' | 'lg'
    pulse: true,
    maxBadge: 99,
  },
  copy: {
    brandName: 'Acme Support',
    heading: 'How can we help?',
    subtitle: 'Send a message to the team.',
    placeholder: 'Write your message...',
  },
  behavior: {
    autoOpen: false,
    closeOnEscape: true,
    submitOnEnter: true,
    hideBranding: false,
    showTimestamps: true,
    pollInterval: 5000,
    quickReplies: ['Billing question', 'SSO setup'],
  },
})

support.open()
support.toggle()
await support.update({ locale: 'ar', theme: 'dark' })
support.setAppearance({ accent: '#0f6292' })
await support.track('project.viewed', { section: 'settings' })
const state = support.getState()
support.close()
support.shutdown() // Sign-out: clears identity, stops work and removes its owned DOM.
```

The customer token must come from your server. Never use a project API key in a
browser. `endpoint` defaults to the hosted module origin; supply it for a separate API
origin. The loader imports the native bundle only when boot is called, mounts a
launcher and messenger, and forwards native events through `on(name, listener)` /
`once(name, listener)` / `off(name, listener)` and `addEventListener`/`removeEventListener`.
On a trusted site with anonymous messaging enabled, set `resumeAnonymousSession`
to retain the conversation across reloads in the same tab. The anonymous token
is stored in the embedding site's session storage under the endpoint and project.
Explicit customer tokens remain in memory. Each embedded API request still
requires the site's exact origin on the project's allowlist.
The Messenger supports English (`en`, the default), German (`de`), and Arabic (`ar`, right-to-left).
Set `locale` in `boot`, or call `support.update({ locale: 'ar' })` to switch language
without resetting the customer session, conversation, draft or focus. The same options
are available on the direct Messenger element. Each controller uses its own locale.
Custom launcher labels and customer or agent messages keep their original text.
Use `createSupport({ container: HTMLElement, inline?: boolean, theme?, position?, appearance? })`
for independent instances owned by a component. A supplied container defaults to inline positioning.
Boot options `mount: HTMLElement` and `inline: boolean` can override those defaults.
Do not mount multiple fixed instances over one another. Reboot or shutdown while
an import/request is pending invalidates the previous operation.

For CSP, allow this asset origin in `script-src` and the API origin in `connect-src`.
The emitted code needs neither inline scripts nor eval. Native shadow styles need
the exact `csp.styleSrc` hashes in the publication manifest. The optional boot
`nonce` is applied as a property to the loader layout style. A strict host should
pin `immutableEntrypoint` from the manifest so a later stable-entry update cannot
change styles independently of its CSP hashes. The browser fixture `/loader-proof`
checks a policy with no unsafe-inline or unsafe-eval and verifies independent
instances, token handling, identity updates and complete shutdown.

## Element API summary

### `hq-support-messenger`
- **Attributes / Properties**: `apiUrl`, `projectId`, `sessionToken` (`attribute: false, reflect: false`), `theme` (`auto | light | dark`), `brandName`, `heading`, `subtitle`, `welcomeTitle`, `welcomeMessage`, `placeholder`, `sendLabel`, `hideBranding`, `showTimestamps`, `submitOnEnter`, `pollInterval`, `maxLength`, `quickReplies` (`attribute: false`), `locale`.
- **Methods**: `boot({ url, project, token?, locale?, theme? })`, `open()`, `close()`, `toggle()`, `openConversation(id)`, `update({ token?, locale?, theme? })`, `configure(options)`, `setTheme(theme)`, `setLocale(locale)`, `setDraft(text)`, `clearDraft()`, `sendMessage(body)`, `useQuickReply(text)`, `track({ event, attributes? })`, `getState()`, `shutdown()`.
- **Events**: `ready`, `opened`, `closed`, `unread`, `delivery`, `draft`, `csat-submitted`, `state-change`, `error`.
- **Parts**: `panel`, `header`, `brand`, `title`, `subtitle`, `close`, `messages`, `message`, `welcome`, `typing`, `composer`, `textarea`, `send-button`, `footer`.

### `hq-support-launcher`
- **Attributes / Properties**: `label`, `unread`, `variant` (`pill | fab | compact`), `size` (`sm | md | lg`), `theme` (`auto | light | dark`), `accent`, `hideLabel`, `hideBadge`, `maxBadge`, `pulse`, `disabled`.
- **Methods**: `setLocale(language, label?)`, `setUnread(count)`, `setExpanded(expanded)`, `setTheme(theme)`, `configure(options)`, `toggle()`.
- **Events**: `opened`, `toggled`.
- **Parts**: `button`, `icon`, `label`, `badge`.

### `hq-support-help-search`
- **Attributes / Properties**: `apiUrl`, `projectId`, `sessionToken` (`attribute: false`), `heading`, `placeholder`, `submitLabel`, `emptyMessage`, `theme`, `hideHeading`, `liveSearch`, `debounceMs`, `minLength`, `maxResults`, `openFirst`.
- **Methods**: `searchQuery(query)`, `clear()`, `configure(options)`, `setTheme(theme)`, `getResults()`.
- **Events**: `results`, `article-select`, `clear`, `error`.
- **Parts**: `container`, `form`, `heading`, `input`, `button`, `results`, `article`, `summary`, `excerpt`, `notice`.

### `hq-support-ticket-form`
- **Attributes / Properties**: `apiUrl`, `projectId`, `sessionToken` (`attribute: false`), `typeId`, `heading`, `description`, `submitLabel`, `subjectLabel`, `subjectPlaceholder`, `detailsLabel`, `detailsPlaceholder`, `successMessage`, `theme`, `hideHeading`, `hideTypeSelector`, `hideRefresh`.
- **Methods**: `prefill({ subject?, body?, typeId?, customFields? })`, `reset()`, `validate()`, `getValues()`, `setTheme(theme)`, `refresh()`, `shutdown()`.
- **Events**: `ready`, `delivery`, `type-change`, `draft-change`, `error`.
- **Parts**: `form`, `heading`, `description`, `label`, `input`, `textarea`, `select`, `submit-button`, `refresh-button`, `notice`.

### `hq-support-ticket-status`
- **Attributes / Properties**: `apiUrl`, `projectId`, `sessionToken` (`attribute: false`), `ticketId`, `heading`, `theme`, `autoLoad`, `defaultScope` (`personal | shared`), `hideHeading`, `hideScopeToggle`, `hideFollowUp`, `hideRefresh`, `emptyMessage`.
- **Methods**: `refresh()`, `showTicket(id)`, `backToTickets()`, `setFilter({ scope?, query?, status? })`, `resetFilters()`, `setTheme(theme)`, `shutdown()`.
- **Events**: `loaded`, `open-conversation`, `scope-change`, `follow-up-sent`, `error`.
- **Parts**: `container`, `detail`, `heading`, `filters`, `list`, `ticket-row`, `status-badge`, `follow-up-form`, `action-button`, `notice`.

When a ticket has a conversation, Open conversation emits `open-conversation`
with `detail.conversationId`. Pass that ID to a Messenger booted with the same
customer session through `await messenger.openConversation(conversationId)`.

```ts
ticketStatus.addEventListener('open-conversation', async (event) => {
  const { conversationId } = (event as CustomEvent<{ conversationId: string }>).detail
  await messenger.openConversation(conversationId)
})
```

## Resolved-conversation feedback

Messenger reads the actual scoped CSAT endpoint after loading/refreshing its
conversation. Projects remain opted out until an owner/admin enables the
question. An eligible own resolved conversation receives a five-score native
radio group and optional comment, without an outbound survey message. The form
keeps its offered question/revision and draft through uncertain delivery, reuses
the operation key for an unchanged retry, and requires explicit review of a
changed question. Its own saved receipt remains an immutable snapshot.

Feedback values and receipts never reflect into host attributes. Switching
customer/project/API identity, shutdown, disconnection or a current revoked
session clears them; generation checks reject stale previous-session responses.

## Compiler boundary

Standalone elements use native component metadata, reactive properties,
`onConnect`/`onDisconnect`, named event methods, and `this.emit`. They do not use
or install the page runtime's ambient `state`, `onMount`, or `window.stx` globals.
The native library compiler supports a different subset from the page compiler:
use bare method names in event directives and property paths in dynamic bindings.

## Verification

`bun test tests/widget-elements.test.ts` checks the emitted package boundary.
`bun test tests/widget-loader.test.ts` verifies the hosted publication manifest,
CSP style hashes, and gzip bundle budget.
