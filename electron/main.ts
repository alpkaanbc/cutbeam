import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  ClipProgress,
  ClipRequest,
  FullVideoRequest,
  ShareHost,
  VideoFormatsUpdate,
} from './types';
import { binManager } from './services/binManager';
import { clipEngine } from './services/clipEngine';
import { copyFileToClipboard, uploadAndShareClip } from './services/shareService';
import { appStore } from './services/store';
import { streamProxy } from './services/streamProxy';
import { appUpdater, getCutbeamVersion } from './services/updateService';

// Allow programmatic preview playback after timeline drags, blur commits, and HLS seeks
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow: BrowserWindow | null = null;

function getIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1060,
    height: 760,
    minWidth: 820,
    minHeight: 620,
    backgroundColor: '#09090b',
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:is-maximized', () => {
    return mainWindow?.isMaximized() ?? false;
  });

  // App info & in-app GitHub Releases updater
  ipcMain.handle('app:version', () => getCutbeamVersion());
  ipcMain.handle('app:update-state', () => appUpdater.getState());
  ipcMain.handle('app:check-update', () => appUpdater.checkForUpdate());
  ipcMain.handle('app:download-update', () => appUpdater.downloadUpdate());
  ipcMain.handle('app:cancel-update-download', () => appUpdater.cancelDownload());
  ipcMain.handle('app:install-update', () => appUpdater.installAndRestart());

  appUpdater.onStatus((info) => {
    mainWindow?.webContents.send('app:update-status', info);
  });

  // Engine management
  ipcMain.handle('engine:status', async () => {
    return binManager.getStatus();
  });

  ipcMain.handle('engine:ensure', async (_e, forceUpdate = false) => {
    await binManager.ensureYtDlp(Boolean(forceUpdate));
    return binManager.getStatus();
  });

  binManager.onStatus((status) => {
    mainWindow?.webContents.send('engine:status-changed', status);
  });

  // Video inspection (fast phase 1 + parallel phase 2 hydration)
  ipcMain.handle('video:fetch', async (_e, url: string) => {
    const settings = appStore.getSettings();
    return clipEngine.fetchVideoInfo(url, settings.cookieBrowser, (update: VideoFormatsUpdate) => {
      mainWindow?.webContents.send('video:formats-ready', update);
    });
  });

  // Clip creation
  ipcMain.handle('clip:create', async (_e, req: ClipRequest) => {
    const jobId = crypto.randomBytes(6).toString('hex');
    const settings = appStore.getSettings();

    const record = await clipEngine.createClip(
      jobId,
      req,
      settings.outputDir,
      settings.cookieBrowser,
      (progress: ClipProgress) => {
        mainWindow?.webContents.send('clip:progress', progress);
      },
    );

    appStore.addHistory(record);

    if (settings.openFolderAfterDownload) {
      shell.showItemInFolder(record.filePath);
    }

    return record;
  });

  // Full video download
  ipcMain.handle('video:download-full', async (_e, req: FullVideoRequest) => {
    const jobId = crypto.randomBytes(6).toString('hex');
    const settings = appStore.getSettings();

    const record = await clipEngine.downloadFullVideo(
      jobId,
      req,
      settings.cookieBrowser,
      (progress: ClipProgress) => {
        mainWindow?.webContents.send('clip:progress', progress);
      },
    );

    appStore.addHistory(record);

    if (settings.openFolderAfterDownload) {
      shell.showItemInFolder(record.filePath);
    }

    return record;
  });

  ipcMain.handle('clip:cancel', async (_e, jobId: string) => {
    return clipEngine.cancelJob(jobId);
  });

  // Sharing & uploading
  ipcMain.handle(
    'share:upload',
    async (
      _e,
      payload: {
        filePath: string;
        host: ShareHost;
        recordId?: string;
        caption?: string;
      },
    ) => {
      const settings = appStore.getSettings();
      const result = await uploadAndShareClip(payload.filePath, payload.host, {
        discordWebhookUrl: settings.discordWebhookUrl,
        caption: payload.caption,
      });

      if (payload.recordId && result.shareUrl) {
        appStore.updateHistoryRecord(payload.recordId, {
          shareUrl: result.shareUrl,
          shareHost: result.host,
        });
      }

      return result;
    },
  );

  ipcMain.handle('share:copy-file', async (_e, filePath: string) => {
    return copyFileToClipboard(filePath);
  });

  // Clipboard & shell helpers
  ipcMain.handle('clipboard:read-text', () => {
    return clipboard.readText();
  });

  ipcMain.handle('clipboard:write-text', (_e, text: string) => {
    clipboard.writeText(text);
    return true;
  });

  ipcMain.handle('shell:show-in-folder', (_e, filePath: string) => {
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('shell:open-file', async (_e, filePath: string) => {
    if (fs.existsSync(filePath)) {
      await shell.openPath(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('shell:open-external', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('shell:open-output-dir', async (_e, dirPath?: string) => {
    const dir = dirPath || appStore.getSettings().outputDir;
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return true;
  });

  ipcMain.handle('dialog:pick-dir', async (_e, initialPath?: string) => {
    if (!mainWindow) return null;
    const defaultPath =
      initialPath && fs.existsSync(initialPath)
        ? initialPath
        : appStore.getSettings().outputDir || app.getPath('videos');
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath,
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  // Settings & history
  ipcMain.handle('settings:get', () => appStore.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => appStore.updateSettings(patch));

  ipcMain.handle('history:get', () => appStore.getHistory());
  ipcMain.handle('history:remove', (_e, id: string) => appStore.removeHistory(id));
  ipcMain.handle('history:clear', () => appStore.clearHistory());
}

app.whenReady().then(async () => {
  await streamProxy.start();
  registerIpcHandlers();
  createWindow();

  binManager.ensureYtDlp().catch((err) => {
    console.warn('[binManager] Background yt-dlp init failed:', err);
  });

  // Lightweight silent GitHub Release check (~2 KB) 2.5s after launch + every 30 min
  const runSilentUpdateCheck = () => {
    appUpdater.checkForUpdate().catch(() => {});
  };
  setTimeout(runSilentUpdateCheck, 2500);
  const updateInterval = setInterval(runSilentUpdateCheck, 30 * 60 * 1000);
  updateInterval.unref();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  streamProxy.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
