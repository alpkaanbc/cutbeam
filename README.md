<p align="center">
  <img src="build/icon.svg" width="84" height="84" alt="Cutbeam Logo" />
</p>

<h1 align="center">Cutbeam</h1>

<p align="center">
  <strong>Minimalist, open-source desktop app to clip, download, and share YouTube videos in seconds.</strong><br/>
  <em>YouTube videolarından saniyeler içinde klip alıp indirebileceğiniz, tam video indirebileceğiniz veya tek tıkla izleme linki paylaşabileceğiniz sade, açık kaynaklı masaüstü uygulaması.</em>
</p>

<p align="center">
  <a href="https://github.com/alpkaanbc/cutbeam/releases/latest">
    <img src="https://img.shields.io/badge/Download-Windows%20.exe-ff3b5c?style=for-the-badge&logo=windows&logoColor=white" alt="Download Windows" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Electron-33-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/License-MIT-ff3b5c?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <img src="docs/screenshot-studio.png" width="860" alt="Cutbeam Studio Screenshot" />
</p>

---

## Features / Özellikler

- **Zero-Clutter Design & Drag-and-Drop** — Paste or drag-and-drop any YouTube link straight into the window, pick start & end times, and click Download or Share.
- **Instant Clipboard Detection** — Automatically detects YouTube links in your clipboard for 1-click loading.
- **Ad-Free Live Preview & Hover Thumbnails** — Local loopback HTTP Range proxy streams video natively inside the app, and hovering the timeline reveals YouTube-style frame preview cards.
- **Precision Range Timeline & Presets** — Drag start/end handles, slide the entire window, type `MM:SS` / `HH:MM:SS` directly (with smart auto-range shifting), snap to `15s` / `30s` / `60s` presets, nudge `±1s`, or double-click chapter markers.
- **All Resolutions, Live Size Estimate & Power Tools** — Export clips as **MP4** (`Max`, `1080p`, `720p`, `480p`, `360p`, `240p`, `144p`), **MP3** (with embedded YouTube album cover & ID3 tags), or **GIF**, with optional **9:16 Vertical** crop, **Mute**, **Discord `<10 MB`** smart compression, **CC Burn-in Subtitles**, inline **custom file naming**, and live pre-download size estimates (`KB` / `MB` / `GB`).
- **Full Video Download Mode** — Switch to **Full Video** (`Tam Video`) to download entire videos (`MP4` / `MP3`) in any resolution (`Max` down to `144p`) to a remembered folder.
- **1-Click Watch-Page Share & Upload**:
  - **Create Watch Link** — Uploads clips to a clean watchable video player page (**Videy** default, **Gofile** fallback, or optional Litterbox/Catbox) and copies the watch URL to your clipboard, with 1-click Watch, WhatsApp, Telegram, and X buttons.
  - **Copy File to Clipboard** — Places the rendered file directly onto your OS clipboard so you can press `Ctrl+V` straight into Discord, WhatsApp Desktop, Telegram, or Slack.
  - **Discord Webhook** — Send clips straight to your Discord channel (auto-switches to a watch link if larger than Discord's direct upload limit).
  - **Timestamped YouTube Link** — Instantly copy `youtu.be/ID?t=XX` without rendering.
- **Zero Setup, Browser Cookies & Auto-Update Check** — Bundles `ffmpeg-static`, auto-manages `yt-dlp`, supports optional browser cookies (`Chrome` / `Edge` / `Firefox` / `Brave` / `Opera`) for restricted videos, and checks GitHub Releases silently for updates.
- **Bilingual UI** — Instant `TR / EN` language switch in the top bar.

<p align="center">
  <img src="docs/screenshot-landing.png" width="420" alt="Cutbeam Landing" />
  <img src="docs/screenshot-full.png" width="420" alt="Cutbeam Quality & Live File Size Picker" />
</p>

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause preview |
| `I` | Set **Start** time to current frame |
| `O` | Set **End** time to current frame |
| `←` / `→` | Seek `-1s` / `+1s` (hold `Shift` for `±5s`) |
| `L` | Toggle selection loop |
| `Ctrl + V` | Paste & load YouTube URL from anywhere in the app |

---

## Download / İndirme

Grab the latest Windows installer (`Cutbeam Setup x.x.x.exe`) or portable executable (`Cutbeam x.x.x.exe`) from the [Releases](https://github.com/alpkaanbc/cutbeam/releases/latest) page.

---

## Development / Geliştirme

### Requirements
- [Node.js](https://nodejs.org/) 20+

```bash
git clone https://github.com/alpkaanbc/cutbeam.git
cd cutbeam
npm install
npm run dev
```

### Build Desktop Packages

```bash
# Windows (NSIS installer + Portable .exe)
npm run dist:win

# macOS (.dmg + .zip)
npm run dist:mac

# Linux (AppImage + .deb)
npm run dist:linux
```

---

## Tech Stack

- **Desktop Shell:** Electron + TypeScript + `esbuild`
- **UI:** React 19 + Tailwind CSS + Lucide Icons
- **Media Engine:** `yt-dlp` (auto-managed from official GitHub Releases) + `ffmpeg-static` (bundled)
- **Preview Engine:** Local loopback HTTP Range proxy (`127.0.0.1`)

---

## License

Released under the [MIT License](LICENSE).
