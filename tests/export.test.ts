import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createVaultKey, decryptVault, encryptVault, makeRecoveryPhrase, unlockMethodOf, unlockWithPhrase, unlockWithSecret, withNewSecret, type WrappedEnvelope } from '../lib/crypto'
import { readImport } from '../lib/importers'
import { CSV_HEADER, serializeCsvExport } from '../lib/transfer'
import { emptyVault, type Entry } from '../lib/types'

const now = new Date().toISOString()
const entry = (fields: Partial<Entry>): Entry => ({ id: crypto.randomUUID(), title: 'GitHub', username: 'mklein-dev', password: 'pw', url: 'https://github.com', notes: '', category: 'Personal', tags: [], favorite: false, createdAt: now, modifiedAt: now, passwordChangedAt: now, ...fields })

test('CSV export comes back unchanged through the importer, quotes, formulas and 2FA included', () => {
  const entries = [
    entry({ title: 'GitHub', password: '=Tr4m,"Gl0w"\n-88!', totp: 'JBSWY3DPEHPK3PXP', tags: ['Work'], favorite: true, notes: 'line one\nline two' }),
    entry({ title: 'Steam', username: 'mara_plays', password: '-start', url: 'https://store.steampowered.com' }),
  ]
  const csv = serializeCsvExport({ ...emptyVault(), entries })
  assert.ok(csv.startsWith(CSV_HEADER))
  const back = readImport(csv, [])
  assert.equal(back.source, 'Bitwarden')
  assert.equal(back.entries.length, 2)
  const [github, steam] = back.entries
  assert.equal(github.password, '=Tr4m,"Gl0w"\n-88!')
  assert.equal(github.totp, 'JBSWY3DPEHPK3PXP')
  assert.deepEqual(github.tags, ['Work'])
  assert.equal(github.favorite, true)
  assert.equal(github.notes, 'line one\nline two')
  assert.equal(steam.password, '-start')
})

test('a backup of a PIN vault opens with its backup password and the phrase, never the PIN', async () => {
  const phrase = makeRecoveryPhrase()
  const key = await createVaultKey('482916', 'pin', phrase)
  const data = { ...emptyVault(), entries: [entry({ totp: 'JBSWY3DPEHPK3PXP' })] }
  const backup = await encryptVault(data, key, await withNewSecret(key, 'a long backup password 7', 'password')) as WrappedEnvelope
  assert.equal(unlockMethodOf(backup), 'password')
  assert.deepEqual(await decryptVault(backup, await unlockWithSecret(backup, 'a long backup password 7')), data)
  assert.deepEqual(await decryptVault(backup, await unlockWithPhrase(backup, phrase)), data)
  await assert.rejects(unlockWithSecret(backup, '482916'))
})
