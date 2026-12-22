import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getHealth } from '../lib/health'
import { backupIsStale, emptyVault, reuseKey, type Entry } from '../lib/types'

const at = '2026-12-01T00:00:00.000Z'
const login = (id: string, password: string, changed = at): Entry => ({ id, title: id, username: 'support@tryvault.download', password, url: '', notes: '', category: 'Personal', tags: [], favorite: false, createdAt: at, modifiedAt: at, passwordChangedAt: changed })

test('ignored shared passwords stop warning until a password changes', () => {
  const a = login('00000000-0000-4000-8000-000000000001', 'Same-Pass-For-Google-1!'), b = login('00000000-0000-4000-8000-000000000002', 'Same-Pass-For-Google-1!')
  const now = Date.parse(at)
  assert.equal(getHealth([a, b], now).reused.length, 2)
  assert.equal(getHealth([a, b], now, [reuseKey(a), reuseKey(b)]).reused.length, 0)
  const changed = { ...b, passwordChangedAt: '2026-12-05T00:00:00.000Z' }
  assert.equal(getHealth([a, changed], now, [reuseKey(a), reuseKey(b)]).reused.length, 1)
})

test('the backup reminder can be snoozed or turned off', () => {
  const data = { ...emptyVault(), entries: [login('00000000-0000-4000-8000-000000000003', 'x-Strong-Pass-99')] }
  const now = Date.parse(at)
  assert.equal(backupIsStale(data, now), true)
  assert.equal(backupIsStale({ ...data, settings: { ...data.settings, backupSnoozedUntil: '2026-12-31T00:00:00.000Z' } }, now), false)
  assert.equal(backupIsStale({ ...data, settings: { ...data.settings, backupSnoozedUntil: '2026-11-30T00:00:00.000Z' } }, now), true)
  assert.equal(backupIsStale({ ...data, settings: { ...data.settings, backupReminderOff: true } }, now), false)
})
