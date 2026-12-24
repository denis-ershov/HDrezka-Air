<p align="center">
  <img src="assets/images/app-icon-rounded.png" alt="HDrezka Air" width="112" height="112" />
</p>

<h1 align="center">HDrezka Air</h1>

<p align="center">
  <strong>Lightweight and fast client for Android TV, TV boxes, and Android smartphones</strong>
</p>

<p align="center">
  <a href="README.md">Русский</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="https://github.com/denis-ershov/HDrezka-Air/releases"><img src="https://img.shields.io/github/v/release/denis-ershov/HDrezka-Air?color=fb531e&label=Release" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Platform-Android%20TV%20%7C%20Android-22c55e" alt="Platform" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License" /></a>
</p>

---

**HDrezka Air** is a modern open-source client forked from [Lumen](https://github.com/falcofemoralis/lumen), redesigned for smooth and reliable playback on smart TVs and low-RAM TV boxes (including 1–2 GB RAM devices), featuring an advanced subtitle system, a local LAN bridge for phone and PC, user profiles, and enhanced privacy controls.

## What’s new in 0.5.0

- Return to the selected card or jump back to the top of the catalog.
- Choose episodes from a compact list, remember audio preferences per profile and set a sleep timer.
- Find the experimental Ultra Lite mode and local diagnostics in Settings.
- The interface supports 12 languages including English, Russian, Ukrainian, Belarusian, Kazakh, German, Spanish, French, Italian, Polish, Portuguese and Turkish.

## Key Features

### Lightweight Performance
- **Performance Profiles (`Auto`, `Ultra Lite`, `Lite`, `Balanced`, `Quality`)** — automatically adapts to device memory or lets you choose your preferred balance in settings.
- **Memory-Friendly UI** — throttled poster loading and downscaled image decoding, toggleable animations, inactive screen cleanup, and automatic image cache clearing before playback.
- **Responsive Catalog** — built-in section caching and smooth remote-first D-Pad navigation.
- **Dark TV Theme by Default** — comfortable living-room interface with no bright flashes on startup.

### Next-Gen Video Player (Media3)
- **Adaptive Buffering** — profile-aware memory buffer limits designed to prevent out-of-memory crashes on budget TV boxes.
- **Automatic CDN Failover** — seamless recovery and fallback to backup CDN servers on network errors.
- **Picture & Audio Enhancements** — Auto Frame Rate (AFR), loudness normalization (AudioFX), seek preview thumbnails, and a quick Skip Intro button.
- **Playback Stats HUD** — optional diagnostics overlay showing codec, resolution, buffer health, and dropped frames.

### Advanced Subtitle System
- **Broad Format Support** — built-in HDrezka subtitles, external `SRT`, `VTT`, `ASS`, and `SSA` files, plus season `ZIP` archives with automatic episode matching (`SxxEyy`).
- **Online & Local Sources** — integrated search via **OpenSubtitles.com** and **SubDL**, as well as instant subtitle upload from your phone or PC over local Wi-Fi.
- **On-the-Fly Adjustments** — `Windows-1251` encoding detection, live delay offset from the remote, FPS drift correction, and **dual subtitles** in two languages simultaneously.
- **Per-Episode Memory** — remembers your chosen subtitle track and timing offset for every episode.

### Local LAN Bridge (QR Code & PC Web Form)
Connect your phone or computer to the same trusted Wi-Fi network as your TV. Scan the QR code or open the local address shown on the TV.
- **QR sign-in** — enter your credentials on your phone. The local form encrypts them before sending them to your TV.
- **Instant Subtitle Upload** — push subtitle files or season ZIP archives straight into the active player.
- **Continue on TV (Handoff)** — send a link and exact timestamp from your browser to the TV and resume right where you left off.

### Profiles, Privacy & Security
- **Local Profiles & Kids Mode** — switch between Main and Kids profiles with age/genre content filtering and optional PIN protection. Five failed attempts trigger a one-minute lockout. Unrated cards require a family or children’s genre.
- **Incognito Mode** — watch without saving local history, search queries, playback timestamps, or server-side progress.
- **Spoiler Shield** — optionally hide episode descriptions.
- **Storage protection** — encrypted MMKV stores session cookies, subtitle API keys and Kids PIN hashes. Android Keystore protects the storage key. Android backup is disabled.

### In-App Updates
- The app selects a compatible APK from [GitHub Releases](https://github.com/denis-ershov/HDrezka-Air/releases). Before installation it checks the file’s SHA-256, package name, higher build number and signing certificate.

## Download

Prebuilt APK packages are available on the [Releases](https://github.com/denis-ershov/HDrezka-Air/releases) page:
- **`arm64-v8a`** — for most modern Android phones, Android TVs, and 64-bit TV boxes.
- **`armeabi-v7a`** — for 32-bit smart TVs and older Android TV boxes.
- **`universal`** — works on both architectures if you are unsure which one your device uses.

## License & Credits

Licensed under the **MIT License** (see [LICENSE](LICENSE)).

- Base fork: [Lumen](https://github.com/falcofemoralis/lumen) (MIT License).
- Caching & poster optimization ideas: [HDREZKA for Windows](https://github.com/eddinwork/HDREZKA) / [HDrezka for macOS](https://github.com/voidboost/hdrezka-swiftui) (MIT License).
- Media3 external subtitle & SAF patterns: [Just Player](https://github.com/moneytoo/Player) (The Unlicense).
