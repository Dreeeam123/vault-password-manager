/**
 * Content Security Policy for the app itself (Android, Windows and web).
 * connect-src allows the app's own files and one outside host: Have I Been Pwned, for the
 * optional leak check that sends 5 characters of a password hash, only after the user turns it
 * on and taps Check. Inline scripts are required by the Next.js static export.
 */
export function contentSecurityPolicy(development = false) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' https://api.pwnedpasswords.com${development ? ' ws: wss:' : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}
