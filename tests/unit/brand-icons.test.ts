import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'bun:test'

const root = new URL('../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root))

/** The first pixel of a PNG: every filter type stores row 0's first pixel unchanged. */
function firstPixelHex(png: Buffer): string {
  let offset = 8
  const data: Buffer[] = []
  let channels = 3
  while (offset < png.length) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    const body = png.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR')
      channels = ({ 2: 3, 6: 4 } as Record<number, number>)[body[9]] ?? 3
    if (type === 'IDAT')
      data.push(body)
    offset += length + 12
  }
  const pixels = inflateSync(Buffer.concat(data))
  expect(channels).toBeGreaterThanOrEqual(3)
  return `#${[...pixels.subarray(1, 4)].map(value => value.toString(16).padStart(2, '0')).join('')}`
}

describe('web favicons match the native app icon (#127)', () => {
  const favicon = read('public/favicon.svg').toString()

  it('serves one mark at both favicon paths', () => {
    expect(read('public/images/logos/favicon.svg').toString()).toBe(favicon)
  })

  it('draws the app icon plate color behind the white h', () => {
    const plate = firstPixelHex(read('resources/desktop/icon.png'))
    expect(favicon).toContain(`<rect width="1024" height="1024" rx="228" fill="${plate}"/>`)
    expect(favicon).toMatch(/<path d="M336 240H464V503[^"]+" fill="#ffffff"\/>/)
  })

  it('links the same favicon in light and dark mode', () => {
    const head = read('resources/partials/head.stx').toString()
    expect(head).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">')
    expect(head).not.toContain('favicon-dark')
  })
})
