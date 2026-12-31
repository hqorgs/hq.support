import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'bun:test'

/**
 * The interaction contract: how links and controls move between rest, hover,
 * press and focus. scripts/validate-interactions.ts measures the built pages
 * in Chrome; this pins the stylesheet rules that make those measurements pass.
 */
const support = readFileSync(new URL('../../public/support.css', import.meta.url), 'utf8')
const home = readFileSync(new URL('../../public/home.css', import.meta.url), 'utf8')

const flat = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')

/** The body of the first rule whose selector list is exactly `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return flat(css).match(new RegExp(`(?:^|[{};]) ?${escaped} \\{([^}]*)\\}`))?.[1] ?? ''
}

/** Everything inside the `prefers-reduced-motion: <value>` blocks of a sheet. */
function motion(css: string, value: 'no-preference' | 'reduce'): string {
  const text = flat(css)
  const marker = `@media (prefers-reduced-motion: ${value}) {`
  let out = ''
  for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + 1)) {
    let depth = 0
    for (let i = at + marker.length - 1; i < text.length; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}' && --depth === 0) { out += text.slice(at, i + 1); break }
    }
  }
  return out
}

describe('the interaction baseline', () => {
  it('declares one timing token', () => {
    expect(flat(support)).toContain('html { --t-interactive: 150ms ease-in-out; }')
  })

  it('eases every link and control at zero specificity, never width or height', () => {
    const body = rule(support, ':where(a[href], button, summary, [role="button"], [role="tab"], input[type="submit"], input[type="button"], label[for])')
    expect(body).toContain('transition-duration: 150ms')
    expect(body).toContain('transition-timing-function: ease-in-out')
    expect(body).toMatch(/transition-property: color, background-color, border-color, opacity, box-shadow/)
    expect(body).not.toMatch(/\b(width|height)\b/)
  })

  it('draws a 2px ring at a 2px offset, bright enough on both grounds', () => {
    const body = rule(support, 'a:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, summary:focus-visible')
    expect(body).toContain('outline: 2px solid var(--accent-bright)')
    expect(body).toContain('outline-offset: 2px')
  })

  it('keeps disabled controls still', () => {
    expect(flat(support)).toContain(':where(button, a, [role="button"], input):is(:disabled, [aria-disabled="true"]):is(:hover, :active) { translate: none !important; scale: none !important; filter: none !important; }')
  })

  it('narrows to fades under reduced motion', () => {
    expect(motion(support, 'reduce')).toContain('transition-property: color, background-color, border-color, opacity, box-shadow, text-decoration-color;')
  })
})

describe('the site buttons and links', () => {
  it('buttons transition colour, depth and motion, not layout', () => {
    const body = rule(support, '.button')
    expect(body).toContain('transition: color var(--t-interactive), background-color var(--t-interactive), border-color var(--t-interactive), box-shadow var(--t-interactive), filter var(--t-interactive), translate var(--t-interactive), scale var(--t-interactive)')
  })

  it('no later rule puts the old timings back on buttons or links', () => {
    expect(flat(support)).not.toMatch(/\.button \{ transition: background 0\.15s/)
    expect(flat(support)).not.toMatch(/(^|[;}] )a \{ transition:/)
    expect(flat(support)).not.toMatch(/\.button:active \{ transform:/)
  })

  it('primary and ghost buttons gain depth, not just a new border', () => {
    expect(rule(support, '.button-teal:hover:not(:disabled, [aria-disabled="true"])')).toContain('box-shadow: 0 10px 26px')
    expect(rule(support, '.button-outline:hover:not(:disabled, [aria-disabled="true"])')).toContain('background: var(--surface-soft)')
    expect(rule(support, '.button-outline:hover:not(:disabled, [aria-disabled="true"])')).toContain('box-shadow:')
    expect(rule(support, '.button-ghost:hover:not(:disabled, [aria-disabled="true"])')).toContain('box-shadow: inset 0 0 0 1px var(--accent-border)')
  })

  it('buttons lift and press, tabs press, only with motion allowed', () => {
    const lift = motion(support, 'no-preference')
    expect(lift).toContain('.button:hover:not(:disabled, [aria-disabled="true"]), .copy-btn:hover:not(:disabled, [aria-disabled="true"]) { translate: 0 -1px; }')
    expect(lift).toContain('{ translate: 0 0; scale: 0.985; }')
    expect(lift).toContain('.install-tab:active, .install-tabs button:active, .billing-toggle button:active { scale: 0.97; }')
  })

  it('inactive tabs, FAQ rows, auth and article links all answer hover', () => {
    expect(rule(support, '.install-tab:not(.is-active):hover, .install-tabs button:not(.is-active):hover, .billing-toggle button:not(.is-active):hover')).toContain('color: var(--ink)')
    expect(rule(support, '.faq-item summary:hover')).toContain('color: var(--accent-ink)')
    expect(rule(support, '.auth-alternate a:hover, .auth-forgot a:hover')).toContain('text-decoration-color: currentColor')
    expect(rule(support, '.article-prose a')).toContain('text-underline-offset: 4px')
    expect(rule(support, '.page-heading a:hover')).toContain('color: var(--ink)')
  })
})

describe('the homepage controls', () => {
  it('pills ease colour, depth and motion on the shared token', () => {
    expect(rule(home, '.rex-pill')).toContain('transition: color var(--t-interactive), background-color var(--t-interactive), box-shadow var(--t-interactive), opacity var(--t-interactive), translate var(--t-interactive), scale var(--t-interactive)')
  })

  it('every pill flavour gains depth on hover', () => {
    expect(rule(home, '.rex-pill--primary:hover')).toContain('box-shadow:')
    expect(rule(home, '.rex-pill--secondary:hover')).toContain('box-shadow: inset 0 0 0 1px')
    expect(rule(home, '.rex-pill--ghost:hover')).toContain('box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.42)')
    expect(rule(home, '.hero-pause-btn:hover')).toContain('box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.42)')
  })

  it('pills lift, discs and arrows nudge, presses settle, only with motion allowed', () => {
    const lift = motion(home, 'no-preference')
    expect(lift).toContain('.rex-pill:hover { translate: 0 -1px; }')
    expect(lift).toContain('.rex-pill:active { translate: 0 0; scale: 0.985; }')
    expect(lift).toContain('.rex-pill:hover .rex-pill-disc, .rex-link:hover i { translate: 2px 0; }')
    expect(lift).toContain('.hero-pause-btn:active, .capability-tab:active { translate: 0 0; scale: 0.97; }')
    expect(flat(home)).not.toMatch(/\.rex-pill:active \{ transform:/)
  })

  it('keeps colour fades under reduced motion', () => {
    expect(motion(home, 'reduce')).toContain('.rex-pill { transition: color var(--t-interactive), background-color var(--t-interactive), box-shadow var(--t-interactive), opacity var(--t-interactive); }')
  })
})

describe('the dashboard controls', () => {
  const consoleCss = readFileSync(new URL('../../public/console.css', import.meta.url), 'utf8')
  const inbox = readFileSync(new URL('../../public/inbox.css', import.meta.url), 'utf8')

  it('breadcrumbs, toolbar links and error-panel links fill their underline on hover', () => {
    expect(rule(support, '.console-link, .console-error a, .inbox-error a')).toContain('text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);')
    expect(rule(support, '.console-link:hover, .console-error a:hover, .inbox-error a:hover')).toContain('text-decoration-color: currentColor;')
    // A later sheet's text-decoration shorthand would reset the colour and undo the hover.
    expect(flat(consoleCss)).not.toMatch(/\.console-link\{[^}]*text-decoration:/)
    expect(flat(inbox)).not.toMatch(/\.inbox-error a\{[^}]*text-decoration:/)
  })

  it('quiet text buttons ease an underline in, and a disabled one does not', () => {
    expect(rule(support, '.text-button, .auth-back')).toContain('text-decoration-color: transparent;')
    expect(rule(support, '.text-button:hover:not(:disabled, [aria-disabled="true"]), .auth-back:hover:not(:disabled, [aria-disabled="true"])')).toContain('text-decoration-color: currentColor;')
  })

  it('the rail logo dims and an unselected inbox filter takes a pill', () => {
    expect(flat(inbox)).toContain('.rail-logo:hover{opacity:.85}')
    expect(flat(inbox)).toContain('.inbox-filters button:not(.selected):hover{background:color-mix(in srgb,var(--ink) 6%,transparent);color:var(--ink)}')
  })

  it('theme cards ease on the shared token, gain a fill, and press only with motion allowed', () => {
    const css = flat(consoleCss)
    expect(css).toContain('transition:border-color var(--t-interactive),background-color var(--t-interactive),box-shadow var(--t-interactive),scale var(--t-interactive)}')
    expect(css).toContain('.theme-card:hover{border-color:var(--accent-border);background:color-mix(in srgb,var(--ink) 4%,var(--surface));box-shadow:0 6px 18px -12px rgba(0,0,0,.45)}')
    expect(css).toContain('@media (prefers-reduced-motion: no-preference){.theme-card:active{scale:.97}}')
    expect(css).not.toMatch(/\.theme-card\{[^}]*transition:border-color \.15s ease/)
  })
})
