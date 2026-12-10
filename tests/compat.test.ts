import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createVaultKey, decryptVault, encryptVault } from '../lib/crypto'
import { parseImportBackup, serializeUnprotectedBackup } from '../lib/transfer'
import { DATA_REVISION, NewerVaultError, emptyVault, parseVaultData, stampVaultData, type Entry } from '../lib/types'

const now = new Date().toISOString()
const github: Entry = { id: crypto.randomUUID(), title: 'GitHub', username: 'mklein-dev', password: 'Tr4m-Gl0w!', url: 'https://github.com', notes: '', category: 'Personal', tags: [], favorite: false, createdAt: now, modifiedAt: now, passwordChangedAt: now, totp: 'JBSWY3DPEHPK3PXP' }

test('saved vaults carry the data revision and keep 2FA keys and code settings', async () => {
  const key = await createVaultKey('A sufficiently long test master!', 'password', null)
  const data = { ...emptyVault(), entries: [github], settings: { ...emptyVault().settings, codes: { layout: 'wallet' as const, color: 'graphite' as const, hidden: true } } }
  const opened = await decryptVault(await encryptVault(data, key), key)
  assert.equal(stampVaultData(data).revision, DATA_REVISION)
  assert.equal(opened.entries[0].totp, 'JBSWY3DPEHPK3PXP')
  assert.equal(opened.settings.codes.layout, 'wallet')
})

test('data from a newer release is refused instead of stripped', () => {
  assert.throws(() => parseVaultData({ ...emptyVault(), revision: DATA_REVISION + 1, futureField: [1] }), NewerVaultError)
  // Vaults from 1.4 have no revision and still open.
  assert.deepEqual(parseVaultData(emptyVault()), emptyVault())
})

test('unprotected backups use version 2 so 1.4 refuses them, and older ones still restore', () => {
  const text = serializeUnprotectedBackup({ ...emptyVault(), entries: [github] })
  assert.equal(JSON.parse(text).version, 2)
  const restored = parseImportBackup(text)
  assert.equal(restored.protection === 'none' && restored.data.entries[0].totp, 'JBSWY3DPEHPK3PXP')
  const old = JSON.stringify({ format: 'vault-unprotected', version: 1, exportedAt: now, data: emptyVault() })
  assert.equal(parseImportBackup(old).protection, 'none')
  const newer = JSON.stringify({ format: 'vault-unprotected', version: 2, exportedAt: now, data: { ...emptyVault(), revision: DATA_REVISION + 1 } })
  assert.throws(() => parseImportBackup(newer), /newer version of Vault/)
})
