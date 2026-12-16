import { spyOn } from 'bun:test'
import assert from 'node:assert/strict'
import * as sdk from '@stacksjs/support/server'

// The framework session action constructs its own SDK client. Opt in only for
// this isolated process's ephemeral API, keeping real HTTP and authentication.
export function allowFixtureApi(origin: string) {
  assert.equal(process.env.APP_ENV, 'test')
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  const create = sdk.createSupportClient
  const factory = spyOn(sdk, 'createSupportClient').mockImplementation(options =>
    create(options.url === origin ? { ...options, allowPrivateHosts: true } : options))
  return () => factory.mockRestore()
}
