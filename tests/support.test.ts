import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerSupport, countUnlock, freshSupport, markShown, supportStage, supportText, type SupportState } from '../lib/support'

const DAY = 86_400_000
const start = Date.UTC(2026, 11, 1)
const unlock = (state: SupportState, times: number, at: number) => { for (let i = 0; i < times; i++) state = countUnlock(state, at); return state }

test('frequent users see the note from day 14 after 30 early unlocks, with the real count', () => {
  let state = unlock(freshSupport(start), 30, start + 3 * DAY)
  assert.equal(supportStage(state, start + 13 * DAY), null)
  assert.equal(supportStage(state, start + 14 * DAY), 'frequent')
  state = unlock(state, 4, start + 15 * DAY)
  assert.equal(state.unlocks, 34)
  assert.match(supportText('frequent', state.unlocks), /unlocked VAULT 34 times/)
})

test('unlocks after day 14 do not count as early', () => {
  const state = unlock(freshSupport(start), 40, start + 15 * DAY)
  assert.equal(state.early, 0)
  assert.equal(supportStage(state, start + 16 * DAY), null)
})

test('occasional users see it after 21 days and 8 unlocks', () => {
  const state = unlock(freshSupport(start), 8, start + 5 * DAY)
  assert.equal(supportStage(state, start + 20 * DAY), null)
  assert.equal(supportStage(state, start + 21 * DAY), 'occasional')
  assert.equal(supportStage(unlock(freshSupport(start), 7, start), start + 30 * DAY), null)
})

test('answers pause it, "No thanks" ends it, and it shows at most 3 times', () => {
  const ready = unlock(freshSupport(start), 10, start)
  const now = start + 22 * DAY
  assert.equal(supportStage(answerSupport(ready, 'later', now), now + 29 * DAY), null)
  assert.equal(supportStage(answerSupport(ready, 'later', now), now + 30 * DAY), 'occasional')
  assert.equal(supportStage(answerSupport(ready, 'support', now), now + 364 * DAY), null)
  assert.equal(supportStage(answerSupport(ready, 'support', now), now + 365 * DAY), 'occasional')
  assert.equal(supportStage(answerSupport(ready, 'never', now), now + 1000 * DAY), null)
  assert.equal(supportStage(markShown(markShown(markShown(ready))), now), null)
})
