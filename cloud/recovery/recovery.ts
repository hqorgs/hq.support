import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { rename } from 'node:fs/promises'

const slotMs = 5 * 60_000
const state = '/var/lib/hq-support-recovery'
const receipt = `${state}/latest.json`

export function snapshotKey(started: number) {
  // Keep one day of five-minute recovery points in a dedicated prefix.
  const slot = Math.floor(started / slotMs) % 288
  return `db-backups/hq-support/recovery-v1/${slot}.tar.gz`
}

interface Receipt {
  started: number
  verified: number
  sha256: string
}

export function validateReceipt(info: Receipt, now: number, requireFresh = true) {
  assert.ok(Number.isSafeInteger(info.started) && info.started > 0 && Number.isSafeInteger(info.verified))
  assert.ok(info.started <= info.verified && info.verified <= now, 'Invalid recovery times.')
  assert.match(info.sha256, /^[a-f0-9]{64}$/)
  if (requireFresh) assert.ok(now - info.started <= 3 * slotMs, 'Recovery point is older than 15 minutes.')
}

async function digest(path: string) {
  const hash = createHash('sha256')
  for await (const part of Bun.file(path).stream()) hash.update(part)
  return hash.digest('hex')
}

async function archive(started: number) {
  const bucket = process.env.HQ_RECOVERY_BUCKET
  assert.ok(bucket, 'Configure the existing HQ backup bucket.')
  // Use the same ts-backups build and instance role as the shared daily job.
  const library = '/etc/hq-support-recovery/ts-backups.js'
  const { resolveImdsCredentials, s3ClientFor } = await import(library)
  const client: Bun.S3Client = s3ClientFor({ type: 's3', bucket, region: 'us-east-1' }, await resolveImdsCredentials())
  return client.file(snapshotKey(started))
}

async function download(info: Receipt, path: string) {
  const remote = await archive(info.started)
  await Bun.write(path, remote.stream())
  assert.equal(await digest(path), info.sha256, 'Off-host snapshot digest mismatch.')
}

async function capture() {
  const started = Date.now()
  const dump = Bun.spawn(['/usr/bin/setpriv', '--reuid=postgres', '--regid=postgres', '--init-groups',
    '/usr/bin/pg_dump', '--no-password', '--role=hq_support', '--no-owner', '--no-acl', '--lock-wait-timeout=10s', 'hq_support'], {
    stdout: Bun.file('database.sql'), stderr: 'ignore',
  })
  assert.equal(await dump.exited, 0, 'PostgreSQL export failed.')
  assert.ok(Bun.file('database.sql').size > 0)
  const result = Bun.spawnSync(['/usr/bin/tar', '-czf', 'snapshot.tar.gz', 'database.sql', '-C', '/var/www',
    'hq-support-main/shared/storage/app', 'hq-support-api/shared/storage/app'], { stderr: 'ignore' })
  assert.ok(result.success, 'Storage capture failed.')
  const sha256 = await digest('snapshot.tar.gz')
  const remote = await archive(started)
  await remote.write(Bun.file('snapshot.tar.gz'))
  const info = { started, verified: 0, sha256 }
  await download(info, 'verified.tar.gz')
  info.verified = Date.now()
  validateReceipt(info, info.verified)
  await Bun.write(`${receipt}.new`, JSON.stringify(info))
  await rename(`${receipt}.new`, receipt)
  console.info('Verified the off-host HQ.support database and both storage trees.')
}

if (import.meta.main) {
  process.umask(0o077)
  const action = Bun.argv[2]
  if (action === 'capture') await capture()
  else {
    const info: Receipt = await Bun.file(receipt).json()
    if (action === 'check') {
      validateReceipt(info, Date.now())
      console.info('Verified HQ.support recovery point within 15 minutes.')
    }
    else if (action === 'download') {
      validateReceipt(info, Date.now(), false)
      await download(info, 'snapshot.tar.gz')
    }
    else throw new Error('Expected capture, check or download.')
  }
}
