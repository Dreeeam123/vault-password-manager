import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entrySchema } from '../lib/types'

const at = '2026-12-01T00:00:00.000Z'
const base = { id: '00000000-0000-4000-8000-000000000010', title: 'Spotify', username: '', password: '', url: '', notes: '', category: 'Personal', tags: [], favorite: false, createdAt: at, modifiedAt: at, passwordChangedAt: at } as const

test('a login can sign in with another account and carry its own small image', () => {
  const linked = entrySchema.parse({ ...base, signIn: { provider: 'google', entryId: '00000000-0000-4000-8000-000000000011' }, customIcon: 'data:image/webp;base64,UklGRg==' })
  assert.equal(linked.signIn?.provider, 'google')
  assert.ok(linked.customIcon)
  assert.throws(() => entrySchema.parse({ ...base, signIn: { provider: 'myspace' } }))
  assert.throws(() => entrySchema.parse({ ...base, customIcon: 'https://evil.example/x.png' }))
  assert.throws(() => entrySchema.parse({ ...base, customIcon: 'data:image/svg+xml;base64,PHN2Zz4=' }))
})
