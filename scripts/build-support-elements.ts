import { copyFile, readdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { widgetRevision } from './lib/support-elements-artifact'

const root = resolve(import.meta.dir, '..')
const build = Bun.spawn(['./buddy', 'build:web-components'], { cwd: root, stdout: 'inherit', stderr: 'inherit' })
if (await build.exited !== 0) throw new Error('Native support element compilation failed')

// Keep the direct element URLs used by existing installations.
const output = resolve(root, 'public/widgets')
const manifest = await Bun.file(resolve(output, 'manifest.json')).json()
const revision = widgetRevision(manifest)
for (const file of ['bundle.js', 'custom-elements.json'])
  await copyFile(resolve(output, revision, file), resolve(output, file))

// Prune stale hashed widget revisions so dist/ and deploy tarballs stay lean.
const entries = await readdir(output, { withFileTypes: true })
for (const entry of entries) {
  if (entry.isDirectory() && entry.name !== revision)
    await rm(resolve(output, entry.name), { recursive: true, force: true })
}
