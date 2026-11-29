import assert from 'node:assert/strict'
import { createLibraryReleaseReader } from '@stacksjs/actions/library/release-network'
import { NPM_REGISTRY_ORIGIN } from '@stacksjs/actions/library/release-registry-auth'
import { packageName } from './support-elements-artifact'

const packageMetadataUrl = `${NPM_REGISTRY_ORIGIN}/${encodeURIComponent(packageName)}`

export async function assertAlphaTagCanAdvance(version: string, read = createLibraryReleaseReader({ retryDelayMs: 5000 }).read) {
  const bytes = await read(packageMetadataUrl)
  assert.ok(bytes, 'Public npm package metadata is required.')
  const metadata = JSON.parse(new TextDecoder().decode(bytes))
  assert.equal(metadata.name, packageName)
  const tags = metadata['dist-tags']
  assert.ok(tags && typeof tags === 'object' && !Array.isArray(tags), 'Invalid npm dist-tag metadata.')
  if (tags.alpha === undefined) return
  const alphaVersion = /^0\.1\.0-alpha\.(?:0|[1-9]\d*)$/
  assert.ok(typeof tags.alpha === 'string' && alphaVersion.test(tags.alpha), 'Invalid current npm alpha tag.')
  assert.match(version, alphaVersion)
  assert.ok(Bun.semver.order(version, tags.alpha) >= 0, 'Publishing this version would move the npm alpha tag backward.')
}
