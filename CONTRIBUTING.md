# Contributing to Cutbeam

Thank you for your interest in contributing to Cutbeam!

## Development Setup

```bash
git clone https://github.com/alpkaanbc/cutbeam.git
cd cutbeam
npm install
npm run dev
```

## Project Structure

- `electron/main.ts` — Electron main process, frameless window & IPC handlers
- `electron/preload.ts` — Typed `contextBridge` API (`window.cutbeam`)
- `electron/services/binManager.ts` — Managed `yt-dlp` downloader & bundled `ffmpeg-static`
- `electron/services/clipEngine.ts` — Two-phase fast video inspection, direct DASH FFmpeg clipping & full video downloads
- `electron/services/streamProxy.ts` — Local Range-request HTTP proxy for smooth ad-free preview
- `electron/services/shareService.ts` — Watch-page uploads (Videy / Gofile / Litterbox / Catbox), Discord webhooks & OS clipboard file copy
- `src/` — React + TypeScript + Tailwind minimalist UI

## Guidelines

1. Keep the UI minimal and clutter-free — avoid unnecessary text, popups, or complex flows.
2. Run `npm run typecheck` and `npm run build` before opening a pull request.
3. Update translation packs in `src/i18n/` (`locales-eu.ts` & `locales-asia.ts`) when adding UI labels — TypeScript enforces 100% key coverage across all 20 supported languages.
