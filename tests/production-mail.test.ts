import { expect, test } from 'bun:test'
import { verifyRecords } from '../scripts/verify-production-mail'

const ip = '192.0.2.11'
function records() {
  return {
    zone: 'hq.support',
    nameservers: ['example.ns.cloudflare.com'],
    mxAddresses: [ip],
    records: [
      { name: 'hq.support', type: 'MX' as const, content: 'mail.hq.support' },
      { name: 'hq.support', type: 'TXT' as const, content: `v=spf1 ip4:${ip} ~all` },
      { name: 'mail._domainkey.hq.support', type: 'TXT' as const, content: 'v=DKIM1; k=rsa; p=YWJj' },
      { name: '_dmarc.hq.support', type: 'TXT' as const, content: 'v=DMARC1; p=quarantine; rua=mailto:postmaster@hq.support' },
    ],
  }
}

test('mail readback checks the attached host and rejects duplicate or incorrect records', () => {
  const facts = records()
  expect(() => verifyRecords(facts, ip)).not.toThrow()
  expect(() => verifyRecords(facts, '192.0.2.22')).toThrow()
  expect(() => verifyRecords({ ...facts, nameservers: ['park.example.test'] }, ip)).toThrow()
  for (const record of facts.records) {
    expect(() => verifyRecords({ ...facts, records: [...facts.records, record] }, ip)).toThrow()
    expect(() => verifyRecords({ ...facts, records: facts.records.filter(item => item !== record) }, ip)).toThrow()
  }
  for (const [index, content] of [
    [0, 'mail.example.test'],
    [1, 'v=spf1 ip4:192.0.2.22 ~all'],
    [2, 'v=DKIM1; k=rsa; p='],
    [3, 'v=DMARC1; p=none; rua=mailto:postmaster@hq.support'],
    [3, 'v=DMARC1; p=quarantine; rua=mailto:other@example.test'],
  ] as const) {
    const changed = records()
    changed.records[index]!.content = content
    expect(() => verifyRecords(changed, ip)).toThrow()
  }
})
