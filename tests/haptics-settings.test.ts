import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settingsSchema, DEFAULT_SETTINGS } from '../lib/types'

test('haptic settings: older vaults keep haptics on and subtle, and an off switch survives', () => {
  const { haptics: _h, hapticStrength: _s, ...legacy } = DEFAULT_SETTINGS
  assert.deepEqual(settingsSchema.parse(legacy), { ...legacy, haptics: true, hapticStrength: 'subtle' })
  // A vault saved by the first haptics beta has only the boolean.
  assert.equal(settingsSchema.parse({ ...legacy, haptics: false }).hapticStrength, 'subtle')
  assert.equal(settingsSchema.parse({ ...legacy, haptics: false }).haptics, false)
  assert.equal(settingsSchema.parse({ ...DEFAULT_SETTINGS, hapticStrength: 'strong' }).hapticStrength, 'strong')
  assert.throws(() => settingsSchema.parse({ ...DEFAULT_SETTINGS, hapticStrength: 'buzz' }))
})
