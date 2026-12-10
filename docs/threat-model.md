# VAULT threat model

This document says what VAULT is built to protect, from whom, and where that protection ends. It describes version 1.5. The technical details are in [SECURITY.md](../SECURITY.md).

## What VAULT protects

- **Secrets:** passwords, usernames, URLs, notes, 2FA keys and settings.
- **The vault key:** the random key that encrypts all of the above.
- **The unlock secrets:** the master password or PIN, and the recovery phrase.

Metadata such as how large the vault file is, when it was last saved, and whether a recovery phrase is set up is visible to anyone who has the file.

## Where the data lives

| Place | What is there | Protection |
|---|---|---|
| App storage on the device (IndexedDB) | Encrypted vault, revision ID, unlock-delay counters, appearance | AES-256-GCM; key wrapped by password or PIN |
| Android Keystore | Keys for fingerprint unlock and the remembered session | Hardware-backed where available; only this app can use them |
| Memory while unlocked | The vault key and the decrypted vault | Cleared on lock, inactivity or backgrounding (best effort) |
| Backup files | Encrypted vault, wrapped by password (never by a PIN alone) and recovery phrase | Same as the device |
| Sync file in a cloud folder | Encrypted vault, wrapped by master password and recovery phrase | Same as the device; PIN vaults cannot sync |
| CSV export | Every secret in plain text | None. The user confirms with their password or PIN and is warned to delete it |
| Have I Been Pwned (only when the leak check runs) | First 5 hex characters of each password's SHA-1 hash, the device's IP address | k-anonymity: each prefix matches hundreds of unrelated hashes; padded responses |

## Who VAULT defends against

**Someone who gets a copy of the encrypted vault.** A stolen backup, a leaked cloud folder, a synced file on a lost laptop. Without the master password or recovery phrase they face Argon2id with 64 MiB of memory per guess, which makes guessing a strong master password impractical. The recovery phrase has 256 bits of randomness and cannot be guessed. This is the main case VAULT is designed for, and the reason backups and sync never rely on a PIN.

**Someone who changes the vault file.** AES-GCM detects any change to the ciphertext. Work factors are fixed values, so a crafted file cannot ask for a weak key derivation. Each wrapped key is tied to its role and to the vault's key ID, so parts cannot be swapped between vaults.

**A cloud provider or a network observer.** There is no VAULT server. The cloud only stores ciphertext. With the leak check off, the app makes no connections at all. With it on, the only connection goes to `api.pwnedpasswords.com`, over HTTPS, without cookies or a referrer, and carries hash prefixes that match many unrelated passwords.

**Someone who picks up the phone while it is locked.** The app locks itself after the chosen auto-lock time, and when it is left if that setting is on. Screenshots and the app switcher preview are blocked. Wrong guesses inside the app are slowed down to up to 5 minutes each.

**A supply-chain problem in a web dependency trying to send data out.** The Content Security Policy and, on the web, the service worker only allow requests to the app's own files and to the Have I Been Pwned range API. This limits where data can go. It does not stop malicious code from reading the vault while it is unlocked.

## Who VAULT does not defend against

**Malware on the device, or someone who controls it while it is unlocked.** Keyloggers, screen readers with bad intent, a malicious browser extension on the web version, a rooted phone with a hostile app. Once the vault is open, its contents are in memory and on screen.

**Offline guessing of a PIN.** A 6-digit PIN has one million possible values. If someone copies the app's storage off a rooted or unlocked phone, they can try every PIN offline, and Argon2id only slows that down. The PIN is meant to protect against a casual person with the phone in hand, not a forensic attacker. People who need more should use a master password.

**Weak master passwords.** VAULT rejects short and common ones, but it cannot measure how guessable a personal password really is.

**Plain-text copies the user makes.** CSV exports, screenshots taken with another device, passwords pasted into other apps. The clipboard is cleared after 15 to 60 seconds, but clipboard managers and keyboards can keep their own history.

**Losing every way in.** With no recovery phrase, forgetting the master password or PIN means the vault cannot be opened. There is no reset, because there is nobody who could perform one.

**Have I Been Pwned itself.** When the leak check runs, the service learns the device's IP address, the time, and a set of hash prefixes. It cannot reverse them into passwords, but it could tell that someone at that address used VAULT's leak check.

## Known limits of the implementation

- JavaScript cannot reliably erase strings from memory. VAULT zeroes the byte arrays it controls and drops references on lock.
- The vault key is extractable inside the app so that a new password, PIN or recovery phrase can wrap it. It is never written to storage unwrapped.
- Clipboard clearing depends on the app being allowed to run. If the system suspends or kills it first, VAULT retries when it resumes and warns when it could not clear it.
- VAULT has not had an independent security audit yet.

## Reporting

Please use GitHub's private vulnerability reporting, as described in [SECURITY.md](../SECURITY.md).
