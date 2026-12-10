import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, readImport } from '../lib/importers'
import { entrySchema, type Entry } from '../lib/types'

const valid = (entries: Entry[]) => entries.forEach(entry => entrySchema.parse(entry))

test('parses quoted CSV with commas, quotes and newlines', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']])
})

test('reads a Bitwarden CSV with folders, favorites, 2FA and non-login items', () => {
  const csv = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n' +
    'Work,1,login,GitHub,,,0,https://github.com/login,mklein-dev,Tr4m-Gl0w!,JBSWY3DPEHPK3PXP\n' +
    ',,login,Spotify,"old, account",,0,spotify.com,mara.klein@gmail.com,sommer2019,\n' +
    ',,note,Wifi at home,secret,,0,,,,\n'
  const result = readImport(csv, [])
  assert.equal(result.source, 'Bitwarden')
  assert.equal(result.entries.length, 2)
  assert.equal(result.skipped, 1)
  assert.equal(result.withCodes, 1)
  const [github, spotify] = result.entries
  assert.equal(github.favorite, true)
  assert.deepEqual(github.tags, ['Work'])
  assert.equal(github.totp, 'JBSWY3DPEHPK3PXP')
  assert.equal(spotify.url, 'https://spotify.com')
  assert.equal(spotify.notes, 'old, account')
  valid(result.entries)
})

test('reads a Bitwarden JSON export and refuses an encrypted one', () => {
  const json = JSON.stringify({ encrypted: false, folders: [{ id: 'f1', name: 'Finance' }], items: [
    { type: 1, name: 'Sparkasse', favorite: true, folderId: 'f1', notes: null, login: { username: 'mara.klein', password: 'Hx7$rLq!', totp: 'otpauth://totp/Sparkasse?secret=JBSWY3DPEHPK3PXP', uris: [{ uri: 'https://sparkasse.de' }] } },
    { type: 3, name: 'Visa', card: {} },
  ] })
  const result = readImport(json, [])
  assert.equal(result.entries.length, 1)
  assert.equal(result.entries[0].tags[0], 'Finance')
  assert.equal(result.withCodes, 1)
  valid(result.entries)
  assert.throws(() => readImport(JSON.stringify({ encrypted: true, items: [] }), []), /encrypted/)
})

test('detects Chrome, Firefox, Apple and 1Password exports', () => {
  assert.equal(readImport('name,url,username,password,note\nGoogle,https://accounts.google.com,mara.klein@gmail.com,pw1,\n', []).source, 'Chrome or Edge')
  assert.equal(readImport('url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged\nhttps://steam.com,mara_plays,pw,,,,,,\n', []).source, 'Firefox')
  assert.equal(readImport('Title,URL,Username,Password,Notes,OTPAuth\nDiscord,https://discord.com,marak,pw,,\n', []).source, 'Apple Passwords or Safari')
  const onePassword = readImport('Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes\nPayPal,paypal.com,mara.klein@gmail.com,pw,,true,false,"money,shop",\n', [])
  assert.equal(onePassword.source, '1Password')
  assert.deepEqual(onePassword.entries[0].tags, ['money', 'shop'])
  valid(onePassword.entries)
})

test('skips duplicates, empty rows and keeps a bad 2FA key in the note', () => {
  const existing = readImport('name,url,username,password,note\nGitHub,github.com,mklein-dev,pw,\n', []).entries
  const result = readImport('name,url,username,password,totp,note\nGitHub,github.com,mklein-dev,pw,,\nSteam,,,,,\nDiscord,discord.com,marak,pw2,not-a-key!,\n', existing)
  assert.equal(result.duplicates, 1)
  assert.equal(result.skipped, 1)
  assert.equal(result.entries[0].totp, undefined)
  assert.match(result.entries[0].notes, /2FA: not-a-key!/)
})

test('rejects files without a password column and Vault backups', () => {
  assert.throws(() => readImport('a,b\n1,2\n', []), /No password column/)
  assert.throws(() => readImport('{"envelope":{}}', []), /Restore a backup/)
})
