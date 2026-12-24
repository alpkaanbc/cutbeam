import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ClipProgress,
  ClipRecord,
  ClipRequest,
  EngineStatus,
  FullVideoRequest,
  ShareHost,
  ShareResult,
  UpdateInfo,
  VideoFormatsUpdate,
  VideoInfo,
} from './types';

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize') as Promise<void>,
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize') as Promise<boolean>,
    close: () => ipcRenderer.invoke('window:close') as Promise<void>,
    isMaximized: () => ipcRenderer.invoke('window:is-maximized') as Promise<boolean>,
    onMaximizedChange: (cb: (maximized: boolean) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
      ipcRenderer.on('window:maximized', listener);
      return () => ipcRenderer.removeListener('window:maximized', listener);
    },
  },
  app: {
    getVersion: () => ipcRenderer.invoke('app:version') as Promise<string>,
    getUpdateState: () => ipcRenderer.invoke('app:update-state') as Promise<UpdateInfo>,
    checkUpdate: () => ipcRenderer.invoke('app:check-update') as Promise<UpdateInfo>,
    downloadUpdate: () => ipcRenderer.invoke('app:download-update') as Promise<UpdateInfo>,
    cancelUpdateDownload: () => ipcRenderer.invoke('app:cancel-update-download') as Promise<boolean>,
    installUpdate: () =>
      ipcRenderer.invoke('app:install-update') as Promise<{ launched: boolean; mode: string }>,
    onUpdateStatus: (cb: (info: UpdateInfo) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, info: UpdateInfo) => cb(info);
      ipcRenderer.on('app:update-status', listener);
      return () => ipcRenderer.removeListener('app:update-status', listener);
    },
  },
  engine: {
    getStatus: () => ipcRenderer.invoke('engine:status') as Promise<EngineStatus>,
    ensure: (forceUpdate = false) =>
      ipcRenderer.invoke('engine:ensure', forceUpdate) as Promise<EngineStatus>,
    onStatusChange: (cb: (status: EngineStatus) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, status: EngineStatus) => cb(status);
      ipcRenderer.on('engine:status-changed', listener);
      return () => ipcRenderer.removeListener('engine:status-changed', listener);
    },
  },
  video: {
    fetch: (url: string) => ipcRenderer.invoke('video:fetch', url) as Promise<VideoInfo>,
    downloadFull: (req: FullVideoRequest) =>
      ipcRenderer.invoke('video:download-full', req) as Promise<ClipRecord>,
    onFormatsReady: (cb: (update: VideoFormatsUpdate) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, update: VideoFormatsUpdate) => cb(update);
      ipcRenderer.on('video:formats-ready', listener);
      return () => ipcRenderer.removeListener('video:formats-ready', listener);
    },
  },
  clip: {
    create: (req: ClipRequest) => ipcRenderer.invoke('clip:create', req) as Promise<ClipRecord>,
    cancel: (jobId: string) => ipcRenderer.invoke('clip:cancel', jobId) as Promise<boolean>,
    onProgress: (cb: (progress: ClipProgress) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, progress: ClipProgress) => cb(progress);
      ipcRenderer.on('clip:progress', listener);
      return () => ipcRenderer.removeListener('clip:progress', listener);
    },
  },
  share: {
    upload: (payload: { filePath: string; host: ShareHost; recordId?: string; caption?: string }) =>
      ipcRenderer.invoke('share:upload', payload) as Promise<ShareResult>,
    copyFile: (filePath: string) => ipcRenderer.invoke('share:copy-file', filePath) as Promise<boolean>,
  },
  clipboard: {
    readText: () => ipcRenderer.invoke('clipboard:read-text') as Promise<string>,
    writeText: (text: string) => ipcRenderer.invoke('clipboard:write-text', text) as Promise<boolean>,
  },
  shell: {
    showInFolder: (filePath: string) =>
      ipcRenderer.invoke('shell:show-in-folder', filePath) as Promise<boolean>,
    openFile: (filePath: string) => ipcRenderer.invoke('shell:open-file', filePath) as Promise<boolean>,
    openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url) as Promise<boolean>,
    openOutputDir: (dirPath?: string) =>
      ipcRenderer.invoke('shell:open-output-dir', dirPath) as Promise<boolean>,
  },
  dialog: {
    pickDir: (initialPath?: string) =>
      ipcRenderer.invoke('dialog:pick-dir', initialPath) as Promise<string | null>,
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get') as Promise<AppSettings>,
    update: (patch: Partial<AppSettings>) =>
      ipcRenderer.invoke('settings:update', patch) as Promise<AppSettings>,
  },
  history: {
    get: () => ipcRenderer.invoke('history:get') as Promise<ClipRecord[]>,
    remove: (id: string) => ipcRenderer.invoke('history:remove', id) as Promise<ClipRecord[]>,
    clear: () => ipcRenderer.invoke('history:clear') as Promise<ClipRecord[]>,
  },
};

contextBridge.exposeInMainWorld('cutbeam', api);

export type CutbeamAPI = typeof api;
