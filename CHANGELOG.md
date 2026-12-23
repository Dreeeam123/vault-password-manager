# Changelog

## 1.6.1

- **VAULT speaks German.** The whole app is now available in German. It follows your device language, and you can switch between English and Deutsch on the first screen or in Settings → Appearance → Language.
- **Copy, switch, paste.** Copying a password and switching to your browser no longer wipes it right away. It stays for the time you chose (30 seconds by default), then Android clears it on its own, even while Vault is locked in the background. Locking Vault yourself still clears it at once.
- **PIN on Windows.** The PIN screens fit smaller windows without scrolling.

## 1.6.0

- **Original logos.** Service icons now show the real logo, in color, on a light tint of the brand color. Google and Microsoft appear in all their colors. Prefer the old look? Settings → Appearance → Service icons → Brand colour.
- **Three new themes with their own shape.** Paper (serif titles, thin lines, no shadows), Terminal (monospace, sharp corners, green on black) and Soft (round, pastel, cushioned), each in light and dark with its own app icon. The older themes have honest names now: Cobalt, Teal and Plum.
- **Sign in with Google, Apple and more.** Mark a login as "Sign in with Google" (or Apple, Microsoft, Facebook, GitHub) and link the account it uses. No password field needed.
- **Your own pictures.** Give any login your own image instead of the service icon.
- **Unfinished logins are kept.** If the vault locks while you add a login, it is saved encrypted and comes back when you unlock.
- **Back goes back.** On Android, the back button closes dialogs and steps back through setup and screens instead of leaving the app.
- **Quieter warnings.** Ignore the "same password" warning for accounts that share a password on purpose, and snooze the backup reminder for 30 days or turn it off.
- **Windows.** A round app icon, and no title bar or frame line: just small window buttons in your theme's colors.
- **Security.** Updated build tools (tar, minimatch).

**Note:** a vault saved by 1.6.0 cannot be opened by older versions. Make a backup before trying an older APK.

## 1.5.1

- **Setup remembers where you were.** Leaving the app during setup no longer starts it over. Your choices are kept on the device; your password, PIN and recovery phrase never are, so after a full restart you only type the password again.
- **Recovery phrase later.** You can skip the recovery phrase during setup, with a password or a PIN, and set it up any time in Settings. The vault reminds you until you do.
- **Smoother setup.** Each step slides in from the side, with a light tick on Continue. Trying looks no longer shows app-icon notices; the icon follows the look you finally pick.
- **Small fixes.** The recovery reminder says PIN for PIN vaults.

## 1.5.0

- **2FA codes.** Paste the setup key when you add a login and Vault shows the 6-digit code next to it. The new Codes tab lists every code as a list, cards or a wallet stack, in brand colors or graphite, and can hide codes until you tap.
- **Import from other apps.** Bitwarden (CSV or unencrypted JSON), Chrome, Edge, Firefox, Apple Passwords, 1Password, Proton Pass, LastPass, KeePassXC, Dashlane, NordPass and most other CSV exports. Folders become tags, 2FA keys come along, duplicates are skipped.
- **PIN unlock and recovery phrase.** Unlock with a PIN instead of the master password, and get back in with a 24-word phrase if you forget it.
- **Scan a QR image.** Choose or paste a screenshot of a 2FA QR code and Vault fills in the key, the site and your username.
- **Leak check, if you want it.** Vault can compare your passwords with Have I Been Pwned. Only the first 5 characters of each password's hash are sent, and only when you tap Check. It is off unless you turn it on during setup or in Settings. On Android, Vault now asks for internet access for this one feature.
- **Stronger word passwords.** The word generator now draws from 2,048 words instead of about 200, so the default 7 words give 77 bits and rate Strong.
- **Guided sync.** Set up sync walks you through Google Drive, OneDrive, Dropbox or Syncthing on Android and Windows.
- **Export to another app.** Save a CSV file that Bitwarden, Proton Pass, 1Password and most others can import.
- **New design.** A calmer layout with pinned logins, logins grouped by date, a rebuilt editor, generator and security check, and a light mode that matches the dark one.

### Before you update

Update every device at the same time. Vault 1.5 saves your vault in a format that 1.4 and older cannot open:

- A device still on 1.4 stops syncing until it is updated. It shows an error; nothing is deleted.
- Backups made with 1.5 can only be restored in 1.5 or newer.
- Vaults that unlock with a PIN cannot sync, and each backup asks for a separate backup password. A PIN is too short to protect a file stored in the cloud.
- From 1.5 on, an older Vault refuses data saved by a newer one instead of opening it and dropping what it does not know.

Export an encrypted backup before you update, just in case.

### Also in 1.5.0

- The next 2FA code is shown beside the current one; code cards count down with a wavy line.
- Swipe a login right to copy its password, left to move it to the trash (phones).
- The login icon and name glide into the detail view.
- Haptics with meaning on Android and iOS: Off, Subtle or Strong, chosen during setup and in Settings. They follow the phone's own touch-feedback setting.
- An occasional, optional Support VAULT note on Android and Windows, counted only on the device.

Older versions: see the GitHub releases.
