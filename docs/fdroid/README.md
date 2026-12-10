# Publishing on F-Droid

What is ready in this repository:

- `fastlane/metadata/android/en-US`: title, descriptions, the 1.5.0 changelog (`changelogs/15.txt`), icon and six phone screenshots. F-Droid reads these straight from the tagged release.
- No Google or proprietary libraries. The Google Services Gradle plugin from the Capacitor template was removed in 1.5; the app never used it.
- Release signing only happens when `VAULT_KEYSTORE_FILE` is set, so F-Droid's build server produces an unsigned APK and signs it with its own key.

Steps for the release:

1. Push the `v1.5.0` tag to the public repository.
2. Fork https://gitlab.com/fdroid/fdroiddata, copy `app.privatevault.mobile.yml` into `metadata/`, and run `fdroid lint` and `fdroid build app.privatevault.mobile:15` locally (fdroidserver).
3. Open a merge request. Reviewers usually ask about the Node.js build step; the `prebuild` lines show how the web part is built from source.

Points reviewers will look at:

- **Anti-features:** none expected. The INTERNET permission is used only for the opt-in leak check against api.pwnedpasswords.com, which is described in the store text. If reviewers disagree, `NonFreeNet` is the only candidate, but Have I Been Pwned's range API is a free public service.
- **Signing:** F-Droid signs with its own key, so the F-Droid build cannot be updated from the GitHub APK and vice versa. Users moving between them must export an encrypted backup first. Reproducible builds would allow F-Droid to ship the developer signature instead; that needs a deterministic Next.js build and is not set up yet.
- **The Node.js version** on the build server must be 22 or newer. If Debian's package is older, the recipe needs to download a pinned Node.js release with a checksum instead.
