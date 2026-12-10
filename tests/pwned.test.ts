import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkLeaks, countInRange } from '../lib/pwned'
import { contentSecurityPolicy } from '../lib/csp'

const sha1 = (text: string) => createHash('sha1').update(text).digest('hex').toUpperCase()

test('only a 5-character hash prefix leaves the device, and each password is asked once', async () => {
  const requests: string[] = []
  const leaked = sha1('sommer2019')
  const fetcher = (async (url: string, init?: RequestInit) => {
    requests.push(url)
    assert.equal((init?.headers as Record<string, string>)['Add-Padding'], 'true')
    const prefix = url.slice(-5)
    const body = prefix === leaked.slice(0, 5) ? `0000000000000000000000000000000000A:0\r\n${leaked.slice(5)}:4821\r\n` : 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:3\r\n'
    return new Response(body)
  }) as typeof fetch
  const found = await checkLeaks([{ id: 'a', password: 'sommer2019' }, { id: 'b', password: 'sommer2019' }, { id: 'c', password: 'Tr4m-Gl0w-River-88!' }, { id: 'd', password: '' }], fetcher)
  assert.equal(requests.length, 2)
  for (const url of requests) assert.match(url, /^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/)
  assert.ok(!requests.some(url => url.includes('sommer')))
  assert.deepEqual([...found], [['a', 4821], ['b', 4821]])
})

test('padding lines with count 0 do not count as leaks, and the CSP allows only this one host', () => {
  assert.equal(countInRange('ABC:0\nDEF:12\n', 'ABC'), 0)
  assert.equal(countInRange('ABC:0\nDEF:12\n', 'DEF'), 12)
  const connect = contentSecurityPolicy().split('; ').find(rule => rule.startsWith('connect-src'))
  assert.equal(connect, "connect-src 'self' https://api.pwnedpasswords.com")
})
