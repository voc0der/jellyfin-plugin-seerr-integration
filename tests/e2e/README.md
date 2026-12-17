# End-to-end harness

Drives the Requests page in a real Jellyfin with this repository's build of the plugin, the
released Seerr Proxy and JavaScript Injector, and a real Seerr, all in throwaway containers.

It checks that Requests appears in each display mode's navigation, that a phone keeps its side
menu on the Requests page, as on Home, that discovery, search, details, requests, edits and
cancels work, and that every request lands in Seerr as the user who made it.

`hint.spec.mjs` covers the menu hint: where it points in each layout, that closing it, tapping it
or opening Requests is remembered for the user on every device, that it stays on Home, that
**Show the hint again to everyone** brings it back, and that an unlinked user, TV mode or a hint
switched off shows nothing.

## Running

Needs Docker, the .NET 10 SDK, Node and internet access (Seerr reads TMDB).

```bash
cd tests/e2e
npm ci
npx playwright install chromium
npx playwright test
```

A run builds the plugin, starts Jellyfin and Seerr, creates three users and links two of them in
Seerr, then runs the tests and removes the containers. About a minute once the images are
cached.

| Variable | Effect |
| --- | --- |
| `HARNESS_KEEP=1` | leave the containers running and print their addresses |
| `JELLYFIN_IMAGE` | another Jellyfin image (default `jellyfin/jellyfin:12.4`) |
| `SEERR_IMAGE` | another Seerr image (default `ghcr.io/seerr-team/seerr:develop`) |
| `PROXY_DIR` | build Seerr Proxy from a checkout instead of using its release |
| `PROXY_ZIP_URL`, `INJECTOR_ZIP_URL` | other release archives |
| `PROXY_ZIP_SHA256`, `INJECTOR_ZIP_SHA256` | their SHA-256, required with another archive |

The default archives are pinned by SHA-256. Their DLLs are loaded into Jellyfin, so a release
asset that changes fails the run instead of being installed.

The users are `alice` and `bob`, both linked in Seerr, and `carol`, who is not. Passwords are
`<name>-harness-pw`; the admin is `admin` / `harness-admin-pw`.

Downloads are cached in `.cache/` and the build goes to `.build/`, inside this folder rather than
the system temp folder: rootless Docker cannot see this process's `/tmp`.

## The real Android app

`android.mjs` runs the menu hint in the official Jellyfin Android app (the pinned 2.7.3 release
APK, checked by SHA-256) in an Android emulator, against the same stack. It types the server's
address into the app's own screen, signs in through the app's WebView, and checks with real taps
that the hint points at the menu button, that the menu marks Requests, and that a closed hint
stays closed when the app is opened again. Screenshots go to `test-results/android/`.

It is a local tool, not part of CI: it needs KVM and the Android SDK (platform tools, emulator,
command-line tools and a system image). About a minute once the emulator has booted.

```bash
cd tests/e2e
ANDROID_HOME=~/Android/Sdk node android.mjs
```

| Variable | Effect |
| --- | --- |
| `ANDROID_HOME` | the Android SDK (required) |
| `ANDROID_AVD` | the emulator to boot, created if missing (default `jellyfin-plugin-hints`) |
| `ANDROID_IMAGE` | its system image (default `system-images;android-36;google_apis;x86_64`) |
| `ANDROID_KEEP=1` | leave the emulator running |
| `JELLYFIN_APK_URL`, `JELLYFIN_APK_SHA256` | another app build, with its SHA-256 |
| `HARNESS_KEEP=1` | leave the containers running |

Use a Google APIs system image, not a Google Play one: the release app's WebView can only be
inspected on a debuggable image, and Google Play images are not. An emulator already running as `emulator-5600` is used as it
is; the app is reinstalled each run, so it always starts at its server screen.
