import { app } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import type { EngineStatus } from '../types';

const execFileAsync = promisify(execFile);

const YTDLP_RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';

function getPlatformYtDlpAsset(): { asset: string; binName: string } {
  if (process.platform === 'win32') {
    return { asset: 'yt-dlp.exe', binName: 'yt-dlp.exe' };
  }
  if (process.platform === 'darwin') {
    return { asset: 'yt-dlp_macos', binName: 'yt-dlp' };
  }
  if (process.arch === 'arm64') {
    return { asset: 'yt-dlp_linux_aarch64', binName: 'yt-dlp' };
  }
  return { asset: 'yt-dlp_linux', binName: 'yt-dlp' };
}

class BinaryManager {
  private downloadPromise: Promise<string> | null = null;
  private cachedVersion: string | null = null;
  private downloadPercent = 0;
  private lastError: string | undefined;
  private listeners = new Set<(status: EngineStatus) => void>();

  onStatus(cb: (status: EngineStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emitStatus(): void {
    const status = this.getStatusSync();
    for (const cb of this.listeners) {
      cb(status);
    }
  }

  getBinDir(): string {
    const dir = path.join(app.getPath('userData'), 'bin');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getYtDlpPath(): string {
    const { binName } = getPlatformYtDlpAsset();
    return path.join(this.getBinDir(), binName);
  }

  getFfmpegPath(): string {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rawPath: string | null = require('ffmpeg-static');
    if (!rawPath) {
      throw new Error('Bundled FFmpeg binary not found.');
    }
    // In packaged Electron apps, unpacked binaries live under app.asar.unpacked
    return rawPath.replace('app.asar', 'app.asar.unpacked');
  }

  /**
   * Returns a JS runtime spec for yt-dlp (--js-runtimes).
   * Uses system Node if found, or falls back to a tiny wrapper invoking Electron with ELECTRON_RUN_AS_NODE=1
   * so end users never need Node.js or Deno installed on their PC.
   */
  getJsRuntimeArgs(): string[] {
    // If system node is in PATH, yt-dlp handles `--js-runtimes node` directly
    // We also prepare an Electron-as-Node fallback script for PCs without Node.js
    const isWin = process.platform === 'win32';
    const pathEnv = process.env.PATH || '';
    const nodeBin = isWin ? 'node.exe' : 'node';
    for (const dir of pathEnv.split(path.delimiter)) {
      if (!dir) continue;
      const candidate = path.join(dir, nodeBin);
      if (fs.existsSync(candidate)) {
        return ['--js-runtimes', `node:${candidate}`];
      }
    }

    // Fallback: create a tiny wrapper invoking Electron's built-in Node runtime
    try {
      const binDir = this.getBinDir();
      if (isWin) {
        const wrapper = path.join(binDir, 'node-runtime.cmd');
        const content = `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" %*\r\n`;
        if (!fs.existsSync(wrapper) || fs.readFileSync(wrapper, 'utf-8') !== content) {
          fs.writeFileSync(wrapper, content, 'utf-8');
        }
        return ['--js-runtimes', `node:${wrapper}`];
      } else {
        const wrapper = path.join(binDir, 'node-runtime.sh');
        const content = `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "$@"\n`;
        if (!fs.existsSync(wrapper) || fs.readFileSync(wrapper, 'utf-8') !== content) {
          fs.writeFileSync(wrapper, content, { mode: 0o755 });
        }
        return ['--js-runtimes', `node:${wrapper}`];
      }
    } catch {
      return [];
    }
  }

  getStatusSync(): EngineStatus {
    const ytdlpExists = fs.existsSync(this.getYtDlpPath());
    let ffmpegExists = false;
    try {
      ffmpegExists = fs.existsSync(this.getFfmpegPath());
    } catch {
      ffmpegExists = false;
    }

    return {
      ytdlpReady: ytdlpExists,
      ytdlpVersion: this.cachedVersion,
      ffmpegReady: ffmpegExists,
      downloading: this.downloadPromise !== null,
      downloadPercent: this.downloadPercent,
      error: this.lastError,
    };
  }

  async getStatus(): Promise<EngineStatus> {
    const ytdlpPath = this.getYtDlpPath();
    if (fs.existsSync(ytdlpPath) && !this.cachedVersion) {
      this.cachedVersion = await this.readYtDlpVersion(ytdlpPath);
    }
    return this.getStatusSync();
  }

  private async readYtDlpVersion(binPath: string): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync(binPath, ['--version'], {
        timeout: 30000,
        windowsHide: true,
      });
      return stdout.trim() || null;
    } catch {
      return null;
    }
  }

  async ensureYtDlp(forceUpdate = false): Promise<string> {
    const targetPath = this.getYtDlpPath();

    if (!forceUpdate && fs.existsSync(targetPath)) {
      try {
        const stat = fs.statSync(targetPath);
        if (stat.size > 1_000_000) {
          if (!this.cachedVersion) {
            // Read version without blocking or triggering an unnecessary re-download
            this.readYtDlpVersion(targetPath).then((ver) => {
              if (ver) {
                this.cachedVersion = ver;
                this.emitStatus();
              }
            });
          }
          return targetPath;
        }
      } catch {
        // fall through to re-download
      }
    }

    if (this.downloadPromise) {
      return this.downloadPromise;
    }

    this.downloadPromise = this.downloadYtDlp(targetPath).finally(() => {
      this.downloadPromise = null;
      this.emitStatus();
    });

    return this.downloadPromise;
  }

  private async downloadYtDlp(targetPath: string): Promise<string> {
    const { asset } = getPlatformYtDlpAsset();
    const url = `${YTDLP_RELEASE_BASE}/${asset}`;
    const tempPath = `${targetPath}.tmp`;

    this.lastError = undefined;
    this.downloadPercent = 0;
    this.emitStatus();

    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Cutbeam/1.0' },
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} while downloading yt-dlp`);
      }

      const total = Number(response.headers.get('content-length') || 0);
      let received = 0;

      const nodeStream = Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream);
      const writeStream = fs.createWriteStream(tempPath);

      nodeStream.on('data', (chunk: Buffer) => {
        received += chunk.length;
        if (total > 0) {
          const next = Math.min(99, Math.round((received / total) * 100));
          if (next !== this.downloadPercent) {
            this.downloadPercent = next;
            this.emitStatus();
          }
        }
      });

      await pipeline(nodeStream, writeStream);

      if (process.platform !== 'win32') {
        fs.chmodSync(tempPath, 0o755);
      }

      if (fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // On Windows, fallback to rename overwrite below
        }
      }
      fs.renameSync(tempPath, targetPath);

      this.downloadPercent = 100;
      this.cachedVersion = await this.readYtDlpVersion(targetPath);
      this.emitStatus();
      return targetPath;
    } catch (err) {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup errors
      }
      this.lastError = err instanceof Error ? err.message : String(err);
      this.emitStatus();
      throw err;
    }
  }
}

export const binManager = new BinaryManager();
