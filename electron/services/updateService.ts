import { app, shell } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pkg from '../../package.json';
import type { UpdateInfo } from '../types';

const DEFAULT_RELEASE_API = 'https://api.github.com/repos/alpkaanbc/cutbeam/releases/latest';
const DEFAULT_RELEASES_PAGE = 'https://github.com/alpkaanbc/cutbeam/releases';

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  digest?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

export function getCutbeamVersion(): string {
  const override = process.env.CUTBEAM_TEST_VERSION?.trim();
  if (override) return override.replace(/^v/i, '');
  return pkg.version || app.getVersion() || '1.2.0';
}

function getReleaseApiUrl(): string {
  const override = process.env.CUTBEAM_UPDATE_API_URL?.trim();
  return override || DEFAULT_RELEASE_API;
}

function parseSemver(ver: string): [number, number, number] {
  const clean = ver.replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

function parseSha256Digest(digest?: string): string | null {
  if (!digest) return null;
  const m = digest.trim().match(/^sha256:([a-f0-9]{64})$/i);
  return m ? m[1].toLowerCase() : null;
}

function sanitizeAssetFileName(name: string): string {
  return path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
}

function selectPlatformAsset(assets: GitHubAsset[]): GitHubAsset | null {
  const valid = assets.filter(
    (a): a is Required<Pick<GitHubAsset, 'name' | 'browser_download_url'>> & GitHubAsset =>
      Boolean(a.name && a.browser_download_url && /^https?:\/\//i.test(a.browser_download_url)),
  );
  if (valid.length === 0) return null;

  if (process.platform === 'win32') {
    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
    const setupExe = valid.find((a) => /setup.*\.exe$/i.test(a.name));
    const portableExe = valid.find((a) => /\.exe$/i.test(a.name) && !/setup/i.test(a.name));
    return isPortable ? portableExe || setupExe || null : setupExe || portableExe || null;
  }

  if (process.platform === 'linux') {
    const appImage = valid.find((a) => /\.AppImage$/i.test(a.name));
    const deb = valid.find((a) => /\.deb$/i.test(a.name));
    return process.env.APPIMAGE ? appImage || deb || null : appImage || deb || null;
  }

  if (process.platform === 'darwin') {
    return valid.find((a) => /\.dmg$/i.test(a.name)) || valid.find((a) => /\.zip$/i.test(a.name)) || null;
  }

  return null;
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function getUpdatesDir(): string {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupOldUpdateFiles(keepFileName: string): void {
  try {
    const dir = getUpdatesDir();
    for (const entry of fs.readdirSync(dir)) {
      if (entry !== keepFileName) {
        fs.rmSync(path.join(dir, entry), { force: true });
      }
    }
  } catch {
    // non-fatal cleanup
  }
}

function escapeBatchValue(val: string): string {
  return val.replace(/%/g, '%%');
}

function escapePosixSingleQuote(val: string): string {
  return val.replace(/'/g, "'\\''");
}

class AppUpdater {
  private state: UpdateInfo = {
    status: 'idle',
    currentVersion: getCutbeamVersion(),
    latestVersion: getCutbeamVersion(),
    releaseUrl: DEFAULT_RELEASES_PAGE,
    hasUpdate: false,
    assetName: null,
    assetSize: null,
    downloadUrl: null,
    canAutoInstall: false,
    downloadPercent: 0,
    downloadedPath: null,
    error: null,
  };

  private expectedSha256: string | null = null;
  private listeners = new Set<(info: UpdateInfo) => void>();
  private downloadAbort: AbortController | null = null;
  private activeDownloadPromise: Promise<UpdateInfo> | null = null;

  getState(): UpdateInfo {
    return { ...this.state };
  }

  onStatus(cb: (info: UpdateInfo) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(patch: Partial<UpdateInfo>): UpdateInfo {
    this.state = { ...this.state, ...patch };
    const snap = this.getState();
    for (const cb of this.listeners) {
      try {
        cb(snap);
      } catch {
        // ignore listener errors
      }
    }
    return snap;
  }

  async checkForUpdate(): Promise<UpdateInfo> {
    if (this.state.status === 'downloading') {
      return this.getState();
    }

    const currentVersion = getCutbeamVersion();
    const prevReadyPath =
      this.state.status === 'ready' && this.state.downloadedPath ? this.state.downloadedPath : null;
    const prevLatest = this.state.latestVersion;

    this.emit({
      status: 'checking',
      currentVersion,
      error: null,
    });

    try {
      const res = await fetch(getReleaseApiUrl(), {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Cutbeam/${currentVersion}`,
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        return this.emit({
          status: prevReadyPath ? 'ready' : 'idle',
          currentVersion,
          latestVersion: prevReadyPath ? prevLatest : currentVersion,
          hasUpdate: Boolean(prevReadyPath),
          error: null,
        });
      }

      const json = (await res.json()) as GitHubReleaseResponse;
      const latestTag = (json.tag_name || currentVersion).replace(/^v/i, '');
      const releaseUrl = json.html_url || `${DEFAULT_RELEASES_PAGE}/latest`;
      const hasUpdate = isNewerVersion(latestTag, currentVersion);

      if (!hasUpdate) {
        this.expectedSha256 = null;
        return this.emit({
          status: 'up-to-date',
          currentVersion,
          latestVersion: latestTag,
          releaseUrl,
          hasUpdate: false,
          assetName: null,
          assetSize: null,
          downloadUrl: null,
          canAutoInstall: false,
          downloadPercent: 0,
          downloadedPath: null,
          error: null,
        });
      }

      const asset = selectPlatformAsset(Array.isArray(json.assets) ? json.assets : []);
      const assetName = asset?.name ? sanitizeAssetFileName(asset.name) : null;
      const assetSize = typeof asset?.size === 'number' && asset.size > 0 ? asset.size : null;
      const downloadUrl = asset?.browser_download_url || null;
      this.expectedSha256 = parseSha256Digest(asset?.digest);

      // Check if exact installer for this version is already downloaded and valid
      if (assetName && downloadUrl) {
        const candidatePath = path.join(getUpdatesDir(), assetName);
        if (fs.existsSync(candidatePath)) {
          try {
            const st = fs.statSync(candidatePath);
            const sizeMatches = !assetSize || st.size === assetSize;
            let hashMatches = true;
            if (sizeMatches && this.expectedSha256) {
              const actual = await computeFileSha256(candidatePath);
              hashMatches = actual === this.expectedSha256;
            }
            if (sizeMatches && hashMatches && st.size > 0) {
              return this.emit({
                status: 'ready',
                currentVersion,
                latestVersion: latestTag,
                releaseUrl,
                hasUpdate: true,
                assetName,
                assetSize,
                downloadUrl,
                canAutoInstall: true,
                downloadPercent: 100,
                downloadedPath: candidatePath,
                error: null,
              });
            }
          } catch {
            // fall through to available
          }
        }
      }

      return this.emit({
        status: 'available',
        currentVersion,
        latestVersion: latestTag,
        releaseUrl,
        hasUpdate: true,
        assetName,
        assetSize,
        downloadUrl,
        canAutoInstall: Boolean(downloadUrl),
        downloadPercent: 0,
        downloadedPath: null,
        error: null,
      });
    } catch {
      return this.emit({
        status: prevReadyPath ? 'ready' : 'idle',
        currentVersion,
        latestVersion: prevReadyPath ? prevLatest : currentVersion,
        hasUpdate: Boolean(prevReadyPath),
        error: null,
      });
    }
  }

  async downloadUpdate(): Promise<UpdateInfo> {
    if (this.activeDownloadPromise) {
      return this.activeDownloadPromise;
    }

    if (!this.state.hasUpdate || !this.state.downloadUrl) {
      await this.checkForUpdate();
    }

    if (
      this.state.status === 'ready' &&
      this.state.downloadedPath &&
      fs.existsSync(this.state.downloadedPath)
    ) {
      return this.getState();
    }

    if (!this.state.hasUpdate) {
      return this.getState();
    }

    // Fallback: if release asset isn't available yet (e.g., CI still building), open GitHub Release page
    if (!this.state.downloadUrl || !this.state.assetName) {
      await shell.openExternal(this.state.releaseUrl);
      return this.getState();
    }

    const downloadUrl = this.state.downloadUrl;
    const assetName = this.state.assetName;
    const expectedSize = this.state.assetSize || 0;
    const expectedSha = this.expectedSha256;

    const updatesDir = getUpdatesDir();
    const finalPath = path.join(updatesDir, assetName);
    const partPath = `${finalPath}.part`;

    const abort = new AbortController();
    this.downloadAbort = abort;

    const task = (async (): Promise<UpdateInfo> => {
      this.emit({
        status: 'downloading',
        downloadPercent: 0,
        downloadedPath: null,
        error: null,
      });

      let writeStream: fs.WriteStream | null = null;

      try {
        const res = await fetch(downloadUrl, {
          headers: {
            'User-Agent': `Cutbeam/${getCutbeamVersion()}`,
          },
          redirect: 'follow',
          signal: abort.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }

        const headerLen = Number.parseInt(res.headers.get('content-length') || '0', 10) || 0;
        const totalBytes = headerLen > 0 ? headerLen : expectedSize;

        fs.rmSync(partPath, { force: true });
        writeStream = fs.createWriteStream(partPath);
        let streamError: Error | null = null;
        writeStream.on('error', (err) => {
          streamError = err;
        });
        const hash = crypto.createHash('sha256');
        const reader = res.body.getReader();

        let received = 0;
        let lastPct = -1;
        let lastEmitMs = 0;

        while (true) {
          if (streamError) throw streamError;
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          hash.update(value);
          received += value.byteLength;

          if (!writeStream.write(value)) {
            await new Promise<void>((resolve, reject) => {
              const ws = writeStream!;
              const onDrain = () => {
                ws.off('error', onErr);
                resolve();
              };
              const onErr = (e: Error) => {
                ws.off('drain', onDrain);
                reject(e);
              };
              ws.once('drain', onDrain);
              ws.once('error', onErr);
            });
          }

          const now = Date.now();
          const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 0;
          if (pct !== lastPct && (now - lastEmitMs >= 100 || pct - lastPct >= 2)) {
            lastPct = pct;
            lastEmitMs = now;
            this.emit({ status: 'downloading', downloadPercent: pct });
          }
        }

        if (streamError) throw streamError;
        await new Promise<void>((resolve, reject) => {
          const ws = writeStream!;
          const onFinish = () => {
            ws.off('error', onErr);
            resolve();
          };
          const onErr = (e: Error) => {
            ws.off('finish', onFinish);
            reject(e);
          };
          ws.once('finish', onFinish);
          ws.once('error', onErr);
          ws.end();
        });
        writeStream = null;

        const actualSha = hash.digest('hex');
        if (expectedSha && actualSha !== expectedSha) {
          throw new Error('Checksum mismatch');
        }

        fs.rmSync(finalPath, { force: true });
        fs.renameSync(partPath, finalPath);
        cleanupOldUpdateFiles(assetName);

        return this.emit({
          status: 'ready',
          downloadPercent: 100,
          downloadedPath: finalPath,
          error: null,
        });
      } catch (err) {
        if (writeStream) {
          try {
            writeStream.destroy();
          } catch {
            // ignore
          }
        }
        fs.rmSync(partPath, { force: true });

        if (abort.signal.aborted) {
          return this.emit({
            status: 'available',
            downloadPercent: 0,
            downloadedPath: null,
            error: null,
          });
        }

        const msg = err instanceof Error ? err.message : String(err);
        return this.emit({
          status: 'error',
          downloadPercent: 0,
          downloadedPath: null,
          error: msg.slice(0, 120),
        });
      } finally {
        this.downloadAbort = null;
        this.activeDownloadPromise = null;
      }
    })();

    this.activeDownloadPromise = task;
    return task;
  }

  cancelDownload(): boolean {
    if (!this.downloadAbort) return false;
    this.downloadAbort.abort();
    return true;
  }

  async installAndRestart(): Promise<{ launched: boolean; mode: string }> {
    const filePath = this.state.downloadedPath;
    if (!filePath || !fs.existsSync(filePath)) {
      if (this.state.releaseUrl) {
        await shell.openExternal(this.state.releaseUrl);
      }
      return { launched: false, mode: 'browser-fallback' };
    }

    const plan = this.buildInstallPlan(filePath);

    // Automated verification hook (never set in production)
    const testHookFile = process.env.CUTBEAM_UPDATE_TEST_HOOK_FILE?.trim();
    if (testHookFile) {
      const sha256 = await computeFileSha256(filePath);
      fs.writeFileSync(
        testHookFile,
        JSON.stringify(
          {
            mode: plan.mode,
            downloadedPath: filePath,
            sha256,
            latestVersion: this.state.latestVersion,
            scriptPreview: plan.scriptContent || null,
          },
          null,
          2,
        ),
        'utf8',
      );
      return { launched: true, mode: plan.mode };
    }

    if (plan.mode === 'win-portable' || plan.mode === 'win-nsis-silent') {
      const scriptPath = path.join(os.tmpdir(), `cutbeam-update-${Date.now()}.cmd`);
      fs.writeFileSync(scriptPath, plan.scriptContent!, 'utf8');
      const child = spawn('cmd.exe', ['/d', '/c', scriptPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      setTimeout(() => app.quit(), 150);
      return { launched: true, mode: plan.mode };
    }

    if (plan.mode === 'win-installer-wizard') {
      const child = spawn(filePath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      setTimeout(() => app.quit(), 150);
      return { launched: true, mode: plan.mode };
    }

    if (plan.mode === 'linux-appimage') {
      fs.chmodSync(filePath, 0o755);
      const scriptPath = path.join(os.tmpdir(), `cutbeam-update-${Date.now()}.sh`);
      fs.writeFileSync(scriptPath, plan.scriptContent!, { mode: 0o755 });
      const child = spawn('sh', [scriptPath], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      setTimeout(() => app.quit(), 150);
      return { launched: true, mode: plan.mode };
    }

    await shell.openPath(filePath);
    setTimeout(() => app.quit(), 250);
    return { launched: true, mode: plan.mode };
  }

  private buildInstallPlan(filePath: string): { mode: string; scriptContent?: string } {
    if (process.platform === 'win32') {
      const portableTarget = process.env.PORTABLE_EXECUTABLE_FILE?.trim();
      const isSetupExe = /setup.*\.exe$/i.test(path.basename(filePath));

      if (portableTarget && !isSetupExe) {
        const safeSrc = escapeBatchValue(filePath);
        const safeDst = escapeBatchValue(portableTarget);
        const scriptContent = [
          '@echo off',
          'setlocal',
          `set "PID=${process.pid}"`,
          ':waitloop',
          'tasklist /FI "PID eq %PID%" 2>NUL | find /I "%PID%" >NUL',
          'if not errorlevel 1 (',
          '  ping -n 2 127.0.0.1 >NUL',
          '  goto waitloop',
          ')',
          'set /a RETRIES=0',
          ':copyloop',
          `copy /Y "${safeSrc}" "${safeDst}" >NUL 2>&1`,
          'if errorlevel 1 (',
          '  set /a RETRIES+=1',
          '  if %RETRIES% LSS 15 (',
          '    ping -n 2 127.0.0.1 >NUL',
          '    goto copyloop',
          '  )',
          ')',
          `start "" "${safeDst}"`,
          `del /F /Q "${safeSrc}" >NUL 2>&1`,
          'del /F /Q "%~f0" >NUL 2>&1',
          '',
        ].join('\r\n');
        return { mode: 'win-portable', scriptContent };
      }

      const exeDir = path.dirname(process.execPath);
      const hasNsisUninstaller = fs.existsSync(path.join(exeDir, 'Uninstall Cutbeam.exe'));
      if (isSetupExe && hasNsisUninstaller) {
        const safeSetup = escapeBatchValue(filePath);
        const safeExe = escapeBatchValue(process.execPath);
        const safeDir = escapeBatchValue(exeDir);
        const scriptContent = [
          '@echo off',
          'setlocal',
          `set "PID=${process.pid}"`,
          ':waitloop',
          'tasklist /FI "PID eq %PID%" 2>NUL | find /I "%PID%" >NUL',
          'if not errorlevel 1 (',
          '  ping -n 2 127.0.0.1 >NUL',
          '  goto waitloop',
          ')',
          `"${safeSetup}" /S /D=${safeDir}`,
          `if exist "${safeExe}" start "" "${safeExe}"`,
          `del /F /Q "${safeSetup}" >NUL 2>&1`,
          'del /F /Q "%~f0" >NUL 2>&1',
          '',
        ].join('\r\n');
        return { mode: 'win-nsis-silent', scriptContent };
      }

      return { mode: 'win-installer-wizard' };
    }

    if (process.platform === 'linux' && process.env.APPIMAGE && /\.AppImage$/i.test(filePath)) {
      const target = escapePosixSingleQuote(process.env.APPIMAGE);
      const src = escapePosixSingleQuote(filePath);
      const scriptContent = [
        '#!/bin/sh',
        `PID=${process.pid}`,
        'while kill -0 "$PID" 2>/dev/null; do sleep 0.5; done',
        `mv -f '${src}' '${target}'`,
        `chmod +x '${target}'`,
        `nohup '${target}' >/dev/null 2>&1 &`,
        'rm -f "$0"',
        '',
      ].join('\n');
      return { mode: 'linux-appimage', scriptContent };
    }

    return { mode: 'open-package' };
  }
}

export const appUpdater = new AppUpdater();

export async function checkForAppUpdate(): Promise<UpdateInfo> {
  return appUpdater.checkForUpdate();
}
