# Security Policy

## Audit status

VAULT has **not** undergone an independent security audit. The full source is public so anyone can review how it works. An audit by a reputable firm is a goal; this file will link the report once one exists.

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository. Include the affected version (Settings → About in the app), platform (Windows or Android), steps to reproduce, and the impact you expect.

Fixes are released before details are made public, and reporters are credited unless they prefer otherwise.

## How VAULT protects your data

A longer write-up of who VAULT defends against, and who it does not, is in [docs/threat-model.md](./docs/threat-model.md).

- **Vault key:** since version 1.5 every vault is encrypted with its own random 256-bit key. That key is stored only in wrapped form: once locked by your master password or PIN, and, if you set one up, once by your recovery phrase. Changing the password or PIN re-wraps the key; the vault itself does not need to be re-encrypted.
- **Key derivation:** a master password is turned into a wrapping key with Argon2id (64 MiB memory, 3 passes, 4 lanes, following RFC 9106) and a random 128-bit salt. A PIN uses a heavier setting (128 MiB, 4 passes, 4 lanes) because it has far fewer possible values. Work factors are fixed and validated, so a hostile file cannot request weaker ones.
- **Recovery phrase:** 24 words (BIP-39 list, 256 bits of randomness). Because the phrase is already a full-strength random key, it goes through HKDF-SHA256 rather than a slow KDF. It is shown once during setup and is never stored.
- **Encryption:** the vault (entries and settings) and every wrapped key use AES-256-GCM with a fresh random 96-bit IV and a 128-bit tag. Each part binds its purpose and the vault's key ID as additional authenticated data (`Vault:v3:data:…`, `Vault:v3:unlock:password|pin:…`, `Vault:v3:recovery:…`), so slots cannot be swapped between vaults or roles.
- **Older formats:** vaults and backups from before 1.5 (PBKDF2-SHA256 or Argon2id with a password-derived key) still open, and are moved to the new format the next time you unlock. Data saved by a newer release than the one running is refused instead of being opened with fields silently dropped.
- **Key handling:** keys are Web Crypto keys held only in memory and discarded on lock, inactivity or backgrounding. The vault key is extractable inside the app so that a new password, PIN or recovery phrase can wrap it; it is never written anywhere unwrapped. On Android, two optional features wrap it with an AES-256-GCM key in the Android Keystore (hardware-backed where available), never storing it next to the ciphertext: fingerprint unlock, whose Keystore key is only released after a strong biometric check, and a remembered session that keeps the vault unlocked across app restarts for as long as your auto-lock setting allows.
- **Unlock delay:** after each wrong password or PIN the app waits longer before the next attempt (2, 4, 8 … up to 300 seconds). This only slows guessing inside the app; see the limits below.
- **Storage:** only the encrypted envelope, a revision ID, unlock-delay counters and appearance settings are stored locally in IndexedDB.
- **Network:** VAULT has no account, server or telemetry. The one optional connection is the leak check (below). A Content Security Policy (`connect-src 'self' https://api.pwnedpasswords.com`) and, on the web, the service worker block every other outgoing request. Brand icons are bundled, so looking one up never goes online.
- **Leak check (off unless you turn it on):** when you tap Check, VAULT hashes each password with SHA-1 on the device and sends only the first 5 hex characters of each hash to `api.pwnedpasswords.com/range/…` (Have I Been Pwned's k-anonymity API) with the `Add-Padding` header, no cookies and no referrer. The rest of the hash, the password and the username never leave the device. Results are kept in memory only while the Security screen is open.
- **Sync:** sync writes the same encrypted envelope to one file in a folder you choose (Google Drive, OneDrive, Dropbox, Syncthing, …). The cloud provider only sees ciphertext. Sync requires a master password; vaults unlocked with a PIN cannot sync, because a PIN is too short to protect a file stored with a third party.
- **Backups and exports:** encrypted backups use the same format. A vault unlocked with a PIN must choose a separate backup password for each backup, for the same reason. The CSV export for moving to another app is plain text by design; it asks for your master password or PIN and warns you before saving.
- **Device protection:** screenshots and the app switcher preview are blocked (`FLAG_SECURE` on Android, content protection on Windows), Android cloud backups are disabled, and copied secrets are flagged as sensitive so Android 13+ hides them in the clipboard preview.

Implementation: [`lib/crypto.ts`](./lib/crypto.ts), [`lib/session.ts`](./lib/session.ts), [`lib/db.ts`](./lib/db.ts), [`lib/pwned.ts`](./lib/pwned.ts), [`lib/csp.ts`](./lib/csp.ts).

## What VAULT does not protect against

- Malware, keyloggers, malicious browser extensions, or anyone with control of your unlocked device.
- Weak master passwords. VAULT rejects master passwords shorter than 12 characters or easy to guess (common words, repeats, simple patterns), but no check can guarantee a password is unguessable. A copy of the vault file can be attacked offline, where the unlock delay does not apply.
- A stolen device with a PIN vault. A 6-digit PIN has one million possible values. Argon2id makes each guess expensive, but someone who copies the app's storage off an unlocked or rooted device can try them all offline. Use a master password if that matters to you; that is also why sync and backups need one.
- Memory forensics. JavaScript cannot guarantee that strings are wiped from memory.
- Clipboard snooping. Copied secrets are always cleared after 15, 30 or 60 seconds and whenever the vault locks. Clearing is best-effort: if the operating system suspends or kills the app first, VAULT retries on the next resume and warns you when it cannot.
- A lost master password or PIN without a recovery phrase. There is no server and no reset; without the phrase the vault cannot be opened.

## Supported versions

Only the latest release receives security fixes.
