<p align="center">
  <img src="build/icon.svg" width="84" height="84" alt="Cutbeam Logo" />
</p>

<h1 align="center">Cutbeam</h1>

<p align="center">
  <strong>Download full YouTube videos, clip exact moments, and share watch links in one click — free & open source for PC.</strong><br/>
  <em>YouTube'dan tam video indirebileceğiniz, saniye saniye klip kesebileceğiniz ve tek tıkla izleme linki paylaşabileceğiniz sade, reklamsız, açık kaynaklı masaüstü uygulaması.</em>
</p>

<p align="center">
  <a href="https://github.com/alpkaanbc/cutbeam/releases/latest">
    <img src="https://img.shields.io/badge/Download-Windows%20%26%20Linux-ff3b5c?style=for-the-badge&logo=github&logoColor=white" alt="Download Cutbeam" />
  </a>
  <a href="https://alpkaanbc.github.io/cutbeam">
    <img src="https://img.shields.io/badge/Website-alpkaanbc.github.io%2Fcutbeam-18181d?style=for-the-badge" alt="Website" />
  </a>
</p>

<p align="center">
  <a href="https://github.com/alpkaanbc/cutbeam/releases/latest"><img src="https://img.shields.io/github/v/release/alpkaanbc/cutbeam?style=flat-square&color=ff3b5c" alt="Latest Release" /></a>
  <a href="https://github.com/alpkaanbc/cutbeam/releases"><img src="https://img.shields.io/github/downloads/alpkaanbc/cutbeam/total?style=flat-square&color=10b981" alt="Downloads" /></a>
  <a href="https://github.com/alpkaanbc/cutbeam/stargazers"><img src="https://img.shields.io/github/stars/alpkaanbc/cutbeam?style=flat-square&color=f59e0b" alt="Stars" /></a>
  <img src="https://img.shields.io/badge/License-MIT-3178C6?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <img src="docs/screenshot-studio.png" width="880" alt="Cutbeam Studio Screenshot" />
</p>

---

## Why Cutbeam? / Neden Cutbeam?

Most YouTube tools are either cluttered command-line scripts or ad-ridden websites that limit resolution and force downloads. **Cutbeam** combines three core workflows into one clean, zero-clutter desktop app:

| 1. Download Full Videos | 2. Clip Exact Moments | 3. Share in One Click |
| --- | --- | --- |
| Download complete YouTube videos as **MP4** (`Max` / `4K` / `1080p` / `720p` / `480p` / `360p` / `240p` / `144p`) or **MP3** with embedded album cover & tags. | Cut frame-accurate clips directly from cached DASH streams without downloading the full video — export as **MP4**, **MP3**, or **GIF**, in **16:9** or **9:16 Vertical**. | Generate a clean **watchable video link** (**Videy** / **Gofile**), copy the file straight to your clipboard (`Ctrl+V` into Discord/WhatsApp/Telegram), or post via **Discord Webhook**. |

---

## Features / Özellikler

### Full Video Downloader / Tam Video İndirme
- **Every Resolution (`144p` to `4K / Max`):** Pick exact quality (`Max`, `1080p`, `720p`, `480p`, `360p`, `240p`, `144p`) with **live estimated file sizes** (`KB` / `MB` / `GB`) before downloading.
- **Fast Stream-Copy Downloads:** Concurrent fragment downloading with zero unnecessary re-encoding.
- **Remembered Save Folder:** Choose your preferred full-video folder once and Cutbeam remembers it automatically.
- **Full Audio MP3:** High-quality `192 kbps` MP3 with embedded YouTube cover art and ID3 title/artist metadata.

### Precision Video Clipper / Hassas Klip Kesme
- **Ad-Free Live Preview & Hover Thumbnails:** Local loopback HTTP Range proxy plays videos smoothly inside the app; hovering the timeline reveals YouTube-style frame preview cards.
- **Timeline + Manual Typing + Presets:** Drag start/end handles, slide the entire window, type `MM:SS` / `HH:MM:SS` directly (with smart auto-range shifting), snap to `15s` / `30s` / `60s` presets, or double-click chapter markers.
- **Power Tools Without Clutter:** Optional **9:16 Vertical** Shorts/Reels crop (with live guide overlay), **Mute** (skips audio download), **Discord `<10 MB`** smart compression, **CC Burn-in Subtitles**, and inline **custom file naming**.

### Effortless Sharing / Tek Tıkla Paylaşım
- **Watchable Video Page Links:** Uploads clips to **Videy** (clean browser video player page, no download wall) with **Gofile**, **Litterbox**, and **Catbox** options — copies the link automatically with 1-click **Watch**, **WhatsApp**, **Telegram**, and **X** buttons.
- **Copy File to Clipboard:** Places the rendered MP4/MP3/GIF directly onto your OS clipboard for instant `Ctrl+V` into Discord, WhatsApp Desktop, Telegram, or Slack.
- **Discord Webhook & Timestamp Links:** Send clips straight to your Discord channel, or copy `youtu.be/ID?t=XX` without rendering.

### Clean Desktop Experience
- **Paste, Auto-Detect, or Drag & Drop:** Detects YouTube links on your clipboard or lets you drag-and-drop URLs directly onto the window.
- **Zero Setup:** Bundles `ffmpeg-static`, auto-downloads/updates official `yt-dlp`, supports optional browser cookies (`Chrome` / `Edge` / `Firefox` / `Brave` / `Opera`) for restricted videos, and checks GitHub Releases silently for updates.
- **20 Languages (Auto-Detected):** Automatically matches your OS language on first launch — supports Turkish, English, Spanish, Portuguese, German, French, Italian, Dutch, Polish, Russian, Ukrainian, Arabic, Hindi, Indonesian, Vietnamese, Thai, Japanese, Korean, Simplified Chinese, and Traditional Chinese.

<p align="center">
  <img src="docs/screenshot-landing.png" width="420" alt="Cutbeam Minimalist Landing" />
  <img src="docs/screenshot-full.png" width="420" alt="Cutbeam Quality & Live File Size Picker" />
</p>

---

## Download / İndirme

- **Windows:** Download `Cutbeam Setup x.x.x.exe` (Installer) or `Cutbeam x.x.x.exe` (Portable — no install needed)
- **Linux:** Download `Cutbeam-x.x.x.AppImage` or `cutbeam_x.x.x_amd64.deb`

👉 **[Get the latest release on GitHub](https://github.com/alpkaanbc/cutbeam/releases/latest)** or visit **[alpkaanbc.github.io/cutbeam](https://alpkaanbc.github.io/cutbeam)**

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

## Development / Geliştirme

```bash
git clone https://github.com/alpkaanbc/cutbeam.git
cd cutbeam
npm install
npm run dev
```

### Build Desktop Packages

```bash
npm run dist:win    # Windows (NSIS installer + Portable .exe)
npm run dist:linux  # Linux (AppImage + .deb)
npm run dist:mac    # macOS (.dmg + .zip)
```

---

## Tech Stack

- **Desktop Shell:** Electron + TypeScript + `esbuild`
- **UI:** React 19 + Tailwind CSS + Lucide Icons
- **Media Engine:** `yt-dlp` (auto-managed from official GitHub Releases) + `ffmpeg-static` (bundled)
- **Preview Engine:** Local loopback HTTP Range proxy (`127.0.0.1`)

---

## License

Released under the [MIT License](LICENSE). If Cutbeam saved you time, consider giving it a ⭐ on GitHub!
