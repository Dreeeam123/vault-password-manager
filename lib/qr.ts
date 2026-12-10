import jsQR from 'jsqr'

/**
 * Reads a QR code from a screenshot or photo, on this device. Large photos are scaled down first
 * (faster, and jsQR copes better), then tried again at full size if that finds nothing.
 */
export async function readQrImage(image: Blob): Promise<string | null> {
  if (image.size > 25_000_000) throw new Error('That image is too large. Use a screenshot of the QR code.')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(image) } catch { throw new Error('That file is not an image Vault can read.') }
  try {
    for (const max of [1200, 2400]) {
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('This device cannot read images.')
      context.drawImage(bitmap, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height)
      const found = jsQR(pixels.data, width, height, { inversionAttempts: 'attemptBoth' })
      pixels.data.fill(0)
      canvas.width = 0
      if (found?.data) return found.data
      if (scale === 1) break
    }
    return null
  } finally { bitmap.close() }
}

/** Turns what a QR code said into a reason it cannot be used, or null when it is a usable 2FA link. */
export function qrProblem(text: string): string | null {
  if (/^otpauth-migration:/i.test(text)) return 'This is a Google Authenticator export. Add each account on its website instead, or copy its setup key.'
  if (/^otpauth:\/\/hotp/i.test(text)) return 'This QR code is for counter-based codes (HOTP). Vault supports the usual time-based codes.'
  if (!/^otpauth:\/\/totp\//i.test(text)) return 'This QR code is not a 2FA setup code.'
  return null
}
