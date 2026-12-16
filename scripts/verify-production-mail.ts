import assert from 'node:assert/strict'
import { appendFile } from 'node:fs/promises'
import { isIPv4 } from 'node:net'
import type { MailDnsFacts } from '@stacksjs/buddy/mail-dns-health'
import { describeMailDnsRecords, gatherMailDnsFacts } from '@stacksjs/buddy/mail-dns-health'

const domain = 'hq.support'
const host = `mail.${domain}`
const dkimSelector = 'mail'

export function verifyRecords(facts: MailDnsFacts, ip: string) {
  assert.ok(isIPv4(ip), 'Missing Hetzner mail address.')
  assert.equal(facts.zone, domain)
  assert.ok(facts.nameservers.length > 0 && facts.nameservers.every(ns => ns.endsWith('.ns.cloudflare.com')), 'Check Cloudflare delegation.')
  assert.deepEqual(facts.mxAddresses, [ip], 'The mail host must resolve directly to the attached server.')
  const check = describeMailDnsRecords({ ...facts, domain, dkimSelector, dmarcPolicy: 'quarantine' })
  assert.equal(check.status, 'pass', check.message)
  const has = (name: string, content: string) => facts.records.some(record => record.name === name && record.type === 'TXT' && record.content === content)
  assert.equal(facts.records.find(record => record.type === 'MX')?.content, host)
  assert.ok(has(domain, `v=spf1 ip4:${ip} ~all`), 'Unexpected mail sender policy.')
  assert.ok(has(`_dmarc.${domain}`, `v=DMARC1; p=quarantine; rua=mailto:postmaster@${domain}`), 'Unexpected DMARC policy or report destination.')
  const key = facts.records.find(record => record.name === `${dkimSelector}._domainkey.${domain}`)?.content
  assert.match(key ?? '', /^v=DKIM1;\s*k=rsa;\s*p=[A-Za-z0-9+/]+={0,2}$/, 'Missing or revoked DKIM key.')
}

async function preflight() {
  const token = process.env.CLOUDFLARE_API_TOKEN
  assert.ok(token, 'Set the production CLOUDFLARE_API_TOKEN secret for hq.support.')
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${domain}`, {
    redirect: 'error', signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${token}` },
  })
  assert.ok(response.ok, 'Cloudflare zone lookup failed.')
  const { result } = await response.json() as { result: { name: string, status: string, permissions: string[] }[] }
  const zone = result[0]
  assert.ok(result.length === 1 && zone?.name === domain && zone.status === 'active', 'Expected the active hq.support zone.')
  assert.ok(zone.permissions.includes('#dns_records:edit') && zone.permissions.includes('#dns_records:read'), 'Buddy needs DNS read and edit access on hq.support.')
  const { default: email } = await import('../config/email')
  assert.ok(email.server.enabled && email.domain === domain && email.server.attachTo === 'stacks')
  const { resolveAttachTargetBox } = await import('@stacksjs/buddy/commands/deploy')
  const { box } = await resolveAttachTargetBox(email.server.attachTo, 'production')
  assert.ok(box?.publicIp && isIPv4(box.publicIp), 'Buddy could not resolve the Stacks mail server.')
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `mail_ip=${box.publicIp}\n`)
  console.info('PASS Cloudflare zone permissions and Buddy mail target lookup')
}

async function readback(ip: string) {
  assert.ok(isIPv4(ip), 'Missing mail address from preflight.')
  for (let attempt = 1; ; attempt++) {
    try {
      verifyRecords(await gatherMailDnsFacts(domain, dkimSelector, 5000), ip)
      break
    }
    catch (error) {
      if (attempt >= 5) throw error
      await Bun.sleep(10000)
    }
  }
  for (const port of [587, 993]) {
    const args = port === 587 ? ['-starttls', 'smtp'] : []
    const probe = Bun.spawnSync(['openssl', 's_client', ...args, '-connect', `${ip}:${port}`, '-servername', host, '-verify_hostname', host, '-verify_return_error'], {
      stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: 15000,
    })
    assert.ok(probe.success && probe.stdout.toString().includes('Verify return code: 0 (ok)'), `Mail TLS validation failed on port ${port}.`)
  }
  console.info('PASS mail host, MX, SPF, DKIM, DMARC, SMTP STARTTLS and IMAPS')
}

if (import.meta.main) {
  assert.equal(process.env.APP_ENV, 'production')
  if (Bun.argv[2] === 'preflight') await preflight()
  else if (Bun.argv[2] === 'readback') await readback(process.env.MAIL_TARGET_IP ?? '')
  else throw new Error('Use preflight or readback.')
}
