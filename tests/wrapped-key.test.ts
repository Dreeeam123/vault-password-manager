import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adoptHeader, createVaultKey, decryptVault, encryptVault, envelopeSchema, hasRecovery, makeRecoveryPhrase, normalizeRecoveryPhrase, parseBackup, sameVaultKey, unlockMethodOf, unlockWithPhrase, unlockWithSecret, withNewSecret, withRecoveryPhrase, type WrappedEnvelope, ARGON2, ARGON2_PIN, fromBase64, toBase64 } from '../lib/crypto'
import { pinProblem } from '../lib/generator'
import { emptyVault, type Entry } from '../lib/types'

const entry = (): Entry => ({ id: crypto.randomUUID(), title: 'Example login', username: 'someone@example.test', password: 'never-in-plain-text-42!', url: 'https://example.test', notes: '', category: 'Personal', tags: [], favorite: false, createdAt: new Date().toISOString(), modifiedAt: new Date().toISOString(), passwordChangedAt: new Date().toISOString() })
const vault = () => { const data = emptyVault(); data.entries.push(entry()); return data }
const PASSWORD = 'Correct horse battery staple 42'
const asWrapped = (envelope: unknown) => { const parsed = envelopeSchema.parse(envelope); assert.equal(parsed.version, 3); return parsed as WrappedEnvelope }

test('a new vault opens with its password and its recovery phrase, and nothing else', async () => {
  const phrase = makeRecoveryPhrase()
  assert.equal(phrase.split(' ').length, 24)
  const data = vault()
  const envelope = asWrapped(await encryptVault(data, await createVaultKey(PASSWORD, 'password', phrase)))
  assert.equal(unlockMethodOf(envelope), 'password')
  assert.ok(hasRecovery(envelope))
  assert.deepEqual({ memory: envelope.unlock.memory, iterations: envelope.unlock.iterations, parallelism: envelope.unlock.parallelism }, ARGON2)
  assert.ok(!JSON.stringify(envelope).includes(data.entries[0].password))
  assert.deepEqual(await decryptVault(envelope, await unlockWithSecret(envelope, PASSWORD)), data)
  // Extra spaces and capitals in a typed phrase are fine.
  assert.deepEqual(await decryptVault(envelope, await unlockWithPhrase(envelope, `  ${phrase.toUpperCase().replace(/ /g, '   ')} `)), data)
  await assert.rejects(unlockWithSecret(envelope, 'Wrong horse battery staple 42'), /Incorrect master password/)
  await assert.rejects(unlockWithPhrase(envelope, makeRecoveryPhrase()), /does not open this vault/)
  // The backup parser accepts it, and fixed work factors cannot be weakened by a hostile file.
  assert.deepEqual(parseBackup(JSON.stringify(envelope)), envelope)
  assert.throws(() => parseBackup(JSON.stringify({ ...envelope, unlock: { ...envelope.unlock, memory: 8 } })))
  assert.throws(() => parseBackup(JSON.stringify({ ...envelope, unlock: { ...envelope.unlock, method: 'pin' } })))
})

test('a PIN vault uses the stronger work factor, and changing the PIN keeps the phrase and the key', async () => {
  const phrase = makeRecoveryPhrase()
  const key = await createVaultKey('583920', 'pin', phrase)
  const data = vault()
  const first = asWrapped(await encryptVault(data, key))
  assert.equal(unlockMethodOf(first), 'pin')
  assert.deepEqual({ memory: first.unlock.memory, iterations: first.unlock.iterations, parallelism: first.unlock.parallelism }, ARGON2_PIN)
  await assert.rejects(unlockWithSecret(first, '583921'), /Incorrect PIN/)

  const header = await withNewSecret(key, PASSWORD, 'password')
  const second = asWrapped(await encryptVault(data, key, header))
  adoptHeader(key, header)
  assert.equal(second.keyId, first.keyId)
  assert.ok(sameVaultKey(first, second))
  assert.ok(second.updatedAt >= first.updatedAt)
  await assert.rejects(unlockWithSecret(second, '583920'))
  const reopened = await unlockWithSecret(second, PASSWORD)
  assert.deepEqual(await decryptVault(second, reopened), data)
  // The same key still opens the older file, which is what lets fingerprint unlock and sync carry on.
  assert.deepEqual(await decryptVault(first, reopened), data)
  assert.deepEqual(await decryptVault(second, await unlockWithPhrase(second, phrase)), data)
  // Later writes use the adopted header.
  assert.equal(asWrapped(await encryptVault(data, key)).unlock.method, 'password')
})

test('recovery can be replaced or removed without touching the password', async () => {
  const oldPhrase = makeRecoveryPhrase(), newPhrase = makeRecoveryPhrase()
  const key = await createVaultKey(PASSWORD, 'password', oldPhrase)
  const data = vault()
  const replaced = asWrapped(await encryptVault(data, key, await withRecoveryPhrase(key, newPhrase)))
  await assert.rejects(unlockWithPhrase(replaced, oldPhrase))
  assert.deepEqual(await decryptVault(replaced, await unlockWithPhrase(replaced, newPhrase)), data)
  const removed = asWrapped(await encryptVault(data, key, await withRecoveryPhrase(key, null)))
  assert.equal(hasRecovery(removed), false)
  await assert.rejects(unlockWithPhrase(removed, newPhrase), /no recovery phrase/)
  assert.deepEqual(await decryptVault(removed, await unlockWithSecret(removed, PASSWORD)), data)
})

test('slots cannot be moved between vaults', async () => {
  const phrase = makeRecoveryPhrase()
  const a = asWrapped(await encryptVault(vault(), await createVaultKey(PASSWORD, 'password', phrase)))
  const b = asWrapped(await encryptVault(vault(), await createVaultKey(PASSWORD, 'password', phrase)))
  assert.equal(sameVaultKey(a, b), false)
  // B's password slot glued onto A's keyId fails authentication instead of opening anything.
  await assert.rejects(unlockWithSecret({ ...a, unlock: b.unlock }, PASSWORD))
  await assert.rejects(unlockWithPhrase({ ...a, recovery: b.recovery }, phrase))
  const tampered = fromBase64(a.ciphertext); tampered[0] ^= 1
  await assert.rejects(decryptVault({ ...a, ciphertext: toBase64(tampered) }, await unlockWithSecret(a, PASSWORD)))
})

test('recovery phrases are checked word by word', () => {
  const phrase = makeRecoveryPhrase()
  assert.equal(normalizeRecoveryPhrase(`\n${phrase.toUpperCase()}\t`), phrase)
  assert.throws(() => normalizeRecoveryPhrase(phrase.split(' ').slice(0, 23).join(' ')), /24 words. You entered 23/)
  const words = phrase.split(' '); words[5] = 'vaulty'
  assert.throws(() => normalizeRecoveryPhrase(words.join(' ')), /misspelled or out of order/)
  assert.throws(() => normalizeRecoveryPhrase('x'.repeat(600)))
})

test('PINs must be 6 to 12 digits and not an obvious pattern', () => {
  for (const ok of ['583920', '90417263', '271828182845']) assert.equal(pinProblem(ok), null, ok)
  for (const bad of ['12345', '1234567890123', '12a456', '111111', '123456', '987654', '890123', '121212', '123123', '011990', '12121990']) assert.notEqual(pinProblem(bad), null, bad)
})

test('bare web addresses are saved as https URLs', async () => {
  const { normalizeUrl, entrySchema } = await import('../lib/types')
  for (const [input, output] of [['github.com', 'https://github.com'], [' www.github.com/login ', 'https://www.github.com/login'], ['//example.test', 'https://example.test'], ['localhost:3000', 'https://localhost:3000'], ['http://intranet.test', 'http://intranet.test'], ['HTTPS://A.TEST', 'HTTPS://A.TEST'], ['', '']]) assert.equal(normalizeUrl(input), output, input)
  for (const unsafe of ['javascript:alert(1)', 'ftp://files.test', 'data:text/html,hi']) {
    assert.equal(normalizeUrl(unsafe), unsafe)
    assert.equal(entrySchema.shape.url.safeParse(unsafe).success, false, unsafe)
  }
})
