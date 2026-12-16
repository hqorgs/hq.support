import { expect, test } from 'bun:test'
import { snapshotKey, validateReceipt } from '../cloud/recovery/recovery'

test('HQ.support rotates only its own five-minute recovery objects every 24 hours', () => {
  const day = Date.UTC(2026, 11, 16)
  const keys = new Set<string>()
  for (let index = 0; index < 288; index++) {
    const time = day + index * 300_000
    const key = snapshotKey(time)
    expect(key).toMatch(/^db-backups\/hq-support\/recovery-v1\/\d+\.tar\.gz$/)
    expect(snapshotKey(time + 299_999)).toBe(key)
    expect(snapshotKey(time + 86_400_000)).toBe(key)
    keys.add(key)
  }
  expect(keys.size).toBe(288)
})

test('recovery freshness starts at capture and rejects stale, future or incomplete receipts', () => {
  const now = Date.UTC(2026, 11, 16)
  const receipt = { started: now - 900_000, verified: now - 1000, sha256: 'a'.repeat(64) }
  expect(() => validateReceipt(receipt, now)).not.toThrow()
  expect(() => validateReceipt(receipt, now + 1)).toThrow()
  expect(() => validateReceipt(receipt, now + 1, false)).not.toThrow()
  for (const change of [{ started: 0 }, { started: now }, { verified: now + 1 }, { verified: NaN }, { sha256: '' }])
    expect(() => validateReceipt({ ...receipt, ...change }, now)).toThrow()
})
