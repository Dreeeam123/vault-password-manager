import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTotp, totpCode, nextTotpCode, groupCode, secondsLeft } from '../lib/totp'

// RFC 6238 appendix B, SHA-1 key "12345678901234567890" in base32.
const RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

test('matches the RFC 6238 test vectors', async () => {
  const config = parseTotp(`otpauth://totp/Test?secret=${RFC}&digits=8`)!
  assert.equal(await totpCode(config, 59_000), '94287082')
  assert.equal(await totpCode(config, 1111111109_000), '07081804')
  assert.equal(await totpCode(config, 20000000000_000), '65353130')
})

test('accepts a bare setup key with spaces and lowercase', async () => {
  const config = parseTotp('gezd gnbv gy3t qojq gezd gnbv gy3t qojq')!
  assert.equal(config.digits, 6)
  assert.equal(await totpCode(config, 59_000), '287082')
})

test('rejects keys that are not base32 or too short', () => {
  assert.equal(parseTotp('hello world 1'), null)
  assert.equal(parseTotp('ABCDEF'), null)
  assert.equal(parseTotp('otpauth://hotp/x?secret=' + RFC), null)
  assert.equal(parseTotp(''), null)
})

test('groups and counts down', () => {
  assert.equal(groupCode('902554'), '902 554')
  assert.equal(secondsLeft(30, 12_000), 18)
})

test('QR codes that are not time-based 2FA links are explained, not accepted', async () => {
  const { qrProblem } = await import('../lib/qr')
  assert.equal(qrProblem('otpauth://totp/GitHub:mklein-dev?secret=JBSWY3DPEHPK3PXP'), null)
  assert.match(qrProblem('otpauth-migration://offline?data=abc')!, /Google Authenticator/)
  assert.match(qrProblem('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP&counter=1')!, /HOTP/)
  assert.match(qrProblem('https://example.com')!, /not a 2FA/)
})

test('the next code is the one the following period will show', async () => {
  const config = parseTotp(`otpauth://totp/Test?secret=${RFC}&digits=8`)!
  // RFC 6238: 59 s is the last second of counter 1, so the next code is counter 2's.
  assert.equal(await nextTotpCode(config, 59_000), await totpCode(config, 60_000))
  assert.notEqual(await nextTotpCode(config, 59_000), await totpCode(config, 59_000))
  // Anywhere inside a period gives the same next code, and it rolls over exactly at the boundary.
  assert.equal(await nextTotpCode(config, 60_000), await totpCode(config, 90_000))
  assert.equal(await nextTotpCode(config, 89_999), await totpCode(config, 90_000))
  assert.equal(await nextTotpCode(config, 90_000), await totpCode(config, 120_000))
  // RFC vector: the code for T = 1111111109 is the "next" one a second earlier only if both share a period.
  assert.equal(await nextTotpCode(config, 1111111079_000), '07081804')
  const minute = parseTotp(`otpauth://totp/Test?secret=${RFC}&period=60`)!
  assert.equal(await nextTotpCode(minute, 30_000), await totpCode(minute, 60_000))
})
