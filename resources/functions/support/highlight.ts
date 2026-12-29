/**
 * Server-side highlighting for the marketing page's code panels.
 *
 * The home page animates code with CSS `clip-path`, which needs the finished
 * markup on the first frame: slicing an HTML string while it types would cut
 * tags in half. So every snippet is tokenized here, in `<script server>`, and
 * the browser only reveals what is already there.
 *
 * These are display lexers, not parsers. Each one escapes first, then matches
 * comments and strings before anything else, so a keyword inside a string is
 * never coloured as code and no input can open a tag.
 */

/** Escape what can open a tag or an entity. Quotes stay literal so strings still match. */
export function escapeHtml(code: string): string {
  return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const KEYWORDS = [
  'import', 'export', 'default', 'from', 'as', 'const', 'let', 'return',
  'async', 'await', 'function', 'new', 'if', 'else', 'for', 'of', 'in',
  'interface', 'type', 'extends', 'throw', 'try', 'catch', 'typeof',
]

const TS_TOKEN = new RegExp([
  '(\\/\\/[^\\n]*)', // comment
  '(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*"|`(?:[^`\\\\]|\\\\.)*`)', // string
  `\\b(${KEYWORDS.join('|')})\\b`,
  '\\b(true|false|null|undefined|\\d+(?:\\.\\d+)?)\\b',
  '\\b([A-Za-z_$][\\w$]*)(?=\\s*\\()', // call
  '\\b([A-Za-z_$][\\w$]*)(?=\\s*:)', // object key
].join('|'), 'g')

/** TypeScript and JavaScript. */
export function highlight(code: string): string {
  return escapeHtml(code).replace(TS_TOKEN, (match, comment, string, keyword, literal, call, prop) => {
    if (comment)
      return `<span class="tok-com">${comment}</span>`
    if (string)
      return `<span class="tok-str">${string}</span>`
    if (keyword)
      return `<span class="tok-key">${keyword}</span>`
    if (literal)
      return `<span class="tok-bool">${literal}</span>`
    if (call)
      return `<span class="tok-fn">${call}</span>`
    if (prop)
      return `<span class="tok-prop">${prop}</span>`
    return match
  })
}

/*
 * Markup, read from the escaped text: a tag opens with `&lt;`, so the tag
 * name, its attributes and their quoted values can be told apart without
 * ever matching a raw `<`.
 */
const HTML_TOKEN = new RegExp([
  '(&lt;!--[\\s\\S]*?--&gt;)', // comment
  '(&lt;\\/?)([a-zA-Z][\\w-]*)', // tag open and name
  '("[^"]*"|\'[^\']*\')', // attribute value
  '\\b([a-zA-Z_:][\\w:.-]*)(?==)', // attribute name
  '(\\/?&gt;)', // tag close
].join('|'), 'g')

/** HTML, including custom elements such as `<hq-support-messenger>`. */
export function highlightHtml(code: string): string {
  return escapeHtml(code).replace(HTML_TOKEN, (match, comment, open, tag, value, attr, close) => {
    if (comment)
      return `<span class="tok-com">${comment}</span>`
    if (open)
      return `<span class="tok-dim">${open}</span><span class="tok-tag">${tag}</span>`
    if (value)
      return `<span class="tok-str">${value}</span>`
    if (attr)
      return `<span class="tok-prop">${attr}</span>`
    if (close)
      return `<span class="tok-dim">${close}</span>`
    return match
  })
}

const CLI_TOKEN = new RegExp([
  '((?:^|(?<=\\n))[ \\t]*#[^\\n]*)', // comment line
  '((?:^|(?<=\\n))[A-Z][A-Z0-9_]*)(?==)', // env key
  '(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*")', // quoted string
  '(https?:\\/\\/[^\\s]+)', // url
  '(&amp;&amp;|\\|\\||\\|)', // shell operators
  '(--?[a-zA-Z0-9][a-zA-Z0-9-]*(?:=[^\\s]+)?)', // flags
  '\\b(buddy|bun|bunx|curl|git)\\b', // binaries
  '\\b([a-z]+:[a-z0-9:-]+)\\b', // namespaced subcommands such as support:install
].join('|'), 'g')

/** Shell and Buddy commands, `# comment` lines and `.env` style `KEY=value` lines. */
export function highlightCli(command: string): string {
  return escapeHtml(command).replace(CLI_TOKEN, (match, comment, envKey, string, url, op, flag, bin, subcommand) => {
    if (comment)
      return `<span class="tok-com">${comment}</span>`
    if (envKey)
      return `<span class="tok-prop">${envKey}</span>`
    if (string)
      return `<span class="tok-str">${string}</span>`
    if (url)
      return `<span class="tok-str">${url}</span>`
    if (op)
      return `<span class="tok-op">${op}</span>`
    if (flag)
      return `<span class="tok-flag">${flag}</span>`
    if (bin)
      return `<span class="tok-cmd">${bin}</span>`
    if (subcommand)
      return `<span class="tok-fn">${subcommand}</span>`
    return match
  })
}

export type CodeLanguage = 'html' | 'ts' | 'cli'

/** Pick the lexer for a snippet's language. */
export function highlightAs(language: CodeLanguage, code: string): string {
  if (language === 'html')
    return highlightHtml(code)
  if (language === 'cli')
    return highlightCli(code)
  return highlight(code)
}
