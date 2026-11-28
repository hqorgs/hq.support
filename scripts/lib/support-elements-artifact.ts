import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { libraryArchiveEntries } from '@stacksjs/actions/library/archive'
import { inspectStandaloneWebComponentPackage } from '@stacksjs/actions/library/web-components'

export const packageName = '@stacksjs/support-elements'
export const elements = ['help-search', 'launcher', 'messenger', 'ticket-form', 'ticket-status'] as const
export const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
export type Payload = Map<string, Uint8Array>
export async function directoryPayload(directory: string): Promise<Payload> {
  const files: Payload = new Map()
  async function visit(prefix: string) {
    for (const name of await readdir(resolve(directory, prefix))) {
      const path = prefix ? `${prefix}/${name}` : name, entry = await lstat(resolve(directory, path))
      assert.ok(!entry.isSymbolicLink(), `Package symlinks are refused: ${path}`)
      if (entry.isDirectory()) await visit(path)
      else { assert.ok(entry.isFile()); files.set(path, new Uint8Array(await Bun.file(resolve(directory, path)).arrayBuffer())) }
    }
  }
  await visit('')
  return files
}
export async function archivePayload(bytes: Uint8Array): Promise<Payload> {
  assert.ok(bytes.length < 10 * 1024 * 1024, 'Package tarball exceeds 10 MiB')
  const entries = await libraryArchiveEntries(bytes, 20 * 1024 * 1024)
  assert.ok(entries.size > 5 && entries.size < 200, 'Unexpected package archive size')
  return entries
}
export function payloadHashes(files: Payload): Record<string, string> { return Object.fromEntries([...files].sort(([left], [right]) => left.localeCompare(right)).map(([name, bytes]) => [name, sha256(bytes)])) }

export function widgetRevision(manifest: { version: string, revision?: string }): string {
  const revision = manifest.revision ?? manifest.version
  assert.ok(typeof revision === 'string' && /^[a-zA-Z0-9.+-]+$/.test(revision) && !['.', '..'].includes(revision), 'Invalid widget version directory')
  return revision
}

export function siteWidgetPayload(hosted: Payload): Payload {
  const manifestBytes = hosted.get('widgets/manifest.json')
  assert.ok(manifestBytes, 'The qualified hosted widget manifest is required')
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as { schemaVersion: number, version: string, revision?: string, entrypoint: string, immutableEntrypoint: string, files: { path: string, sha256: string }[] }
  assert.equal(manifest.schemaVersion, 1)
  const prefix = `widgets/${widgetRevision(manifest)}`
  const paths = ['support.js', `${prefix}/support.js`, `${prefix}/bundle.js`, `${prefix}/custom-elements.json`]
  assert.equal(manifest.entrypoint, '/support.js')
  assert.equal(manifest.immutableEntrypoint, `/${prefix}/support.js`)
  assert.deepEqual(manifest.files.map(file => file.path).sort(), paths.map(path => `/${path}`).sort())

  const files: Payload = new Map([['widgets/manifest.json', manifestBytes], [`${prefix}/manifest.json`, manifestBytes]])
  for (const path of paths) {
    const bytes = hosted.get(path)
    assert.ok(bytes, `Missing qualified widget asset ${path}`)
    assert.equal(sha256(bytes), manifest.files.find(file => file.path === `/${path}`)?.sha256, `Wrong widget asset digest for ${path}`)
    files.set(path, bytes)
  }
  files.set('widgets/bundle.js', files.get(`${prefix}/bundle.js`)!)
  files.set('widgets/custom-elements.json', files.get(`${prefix}/custom-elements.json`)!)
  return files
}

export function inspectPayload(files: Payload, expectedVersion?: string) {
  return inspectStandaloneWebComponentPackage(files, {
    name: packageName,
    version: expectedVersion,
    tags: elements.map(name => 'hq-support-' + name),
    license: 'MIT',
    access: 'public',
    blockedMarkers: /process\.env|SUPPORTHQ_(?:READ_)?KEY|STRIPE_SECRET_KEY|AWS_SECRET_ACCESS_KEY|SUPPORT_EMAIL_REPLY_KEY|enterprise\/license|app\/Support\//,
  })
}
export async function materialize(files: Payload, directory: string) {
  for (const [path, bytes] of files) {
    const target = resolve(directory, path)
    assert.ok(target.startsWith(resolve(directory) + sep)); await mkdir(resolve(target, '..'), { recursive: true }); await Bun.write(target, bytes)
  }
}
